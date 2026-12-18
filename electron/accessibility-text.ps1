function Invoke-PhantomAccessibilityText {
  param(
    [Parameter(Mandatory = $true)]
    [string]$ConfigJson
  )

  $stopwatch = [System.Diagnostics.Stopwatch]::StartNew()

  function Write-Result {
    param([hashtable]$Result)

    if (-not $Result.ContainsKey("durationMs")) {
      $Result.durationMs = [int]$stopwatch.ElapsedMilliseconds
    }

    $Result | ConvertTo-Json -Compress -Depth 6
  }

  try {
    $config = $ConfigJson | ConvertFrom-Json
    $maxChars = 8000
    if ($config.maxChars) {
      $maxChars = [Math]::Max(1, [Math]::Min([int]$config.maxChars, 20000))
    }
    # Stop walking the window after this long and return what was read so far.
    $timeBudgetMs = 6000
    if ($config.timeBudgetMs) {
      $timeBudgetMs = [Math]::Max(500, [Math]::Min([int]$config.timeBudgetMs, 20000))
    }
    $maxElements = 4000

    $excludeProcessIds = New-Object "System.Collections.Generic.HashSet[int]"
    if ($config.excludeProcessId) {
      [void]$excludeProcessIds.Add([int]$config.excludeProcessId)
    }
    if ($config.excludeProcessIds) {
      foreach ($processId in $config.excludeProcessIds) {
        if ($processId) {
          [void]$excludeProcessIds.Add([int]$processId)
        }
      }
    }
    $excludedTitleFragment = ""
    if ($config.appName) {
      $excludedTitleFragment = [string]$config.appName
    }

    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes

    $AE = [System.Windows.Automation.AutomationElement]
    $rootElement = $AE::RootElement
    $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker

    # Every property read below comes from this cache, so each element costs
    # one cross-process call instead of one per property.
    $cache = New-Object System.Windows.Automation.CacheRequest
    $cache.Add($AE::NameProperty)
    $cache.Add($AE::IsOffscreenProperty)
    $cache.Add($AE::ControlTypeProperty)
    $cache.Add($AE::ProcessIdProperty)
    $cache.Add([System.Windows.Automation.ValuePattern]::ValueProperty)
    $cache.Add([System.Windows.Automation.TextPattern]::Pattern)
    $cache.TreeScope = [System.Windows.Automation.TreeScope]::Element

    function Get-Cached {
      param($Element, $Property)
      try {
        $value = $Element.GetCachedPropertyValue($Property, $true)
        if ([object]::ReferenceEquals($value, $AE::NotSupported)) { return $null }
        return $value
      } catch {
        return $null
      }
    }

    function Test-CandidateWindow {
      param($Element)
      if (-not $Element) { return $false }
      $processId = [int](Get-Cached $Element $AE::ProcessIdProperty)
      if ($processId -le 0 -or $excludeProcessIds.Contains($processId)) { return $false }
      if (Get-Cached $Element $AE::IsOffscreenProperty) { return $false }
      $title = [string](Get-Cached $Element $AE::NameProperty)
      if ([string]::IsNullOrWhiteSpace($title)) { return $false }
      if (
        -not [string]::IsNullOrWhiteSpace($excludedTitleFragment) -and
        $title.IndexOf($excludedTitleFragment, [System.StringComparison]::OrdinalIgnoreCase) -ge 0
      ) {
        return $false
      }
      return $true
    }

    function Get-TargetWindow {
      # The top-level ancestor of the focused element is the foreground window.
      try {
        $element = $AE::FocusedElement
        $topLevel = $null
        while ($element -and -not $element.Equals($rootElement)) {
          $topLevel = $element
          $element = $walker.GetParent($element)
        }
        if ($topLevel) {
          $topLevel = $topLevel.GetUpdatedCache($cache)
          if (Test-CandidateWindow $topLevel) { return $topLevel }
        }
      } catch {
      }

      # Ai.Intvra itself has focus, so use the topmost other visible window.
      $window = $walker.GetFirstChild($rootElement, $cache)
      while ($window) {
        if (Test-CandidateWindow $window) { return $window }
        $window = $walker.GetNextSibling($window, $cache)
      }
      return $null
    }

    $targetWindow = Get-TargetWindow
    if (-not $targetWindow) {
      Write-Result @{
        text = "";
        windowTitle = "";
        processId = 0;
        elementCount = 0;
        truncated = $false;
        error = "No active external window was found.";
      }
      return
    }

    $windowTitle = [string](Get-Cached $targetWindow $AE::NameProperty)
    $windowProcessId = [int](Get-Cached $targetWindow $AE::ProcessIdProperty)

    $texts = New-Object "System.Collections.Generic.List[string]"
    $seen = New-Object "System.Collections.Generic.HashSet[string]"
    $script:charCount = 0
    $script:truncated = $false
    $script:timedOut = $false

    function Add-AccessibleText {
      param([string]$Value)

      if ([string]::IsNullOrWhiteSpace($Value) -or $script:truncated) {
        return
      }

      $clean = (($Value -replace "\s+", " ").Trim())
      if ($clean.Length -lt 2) {
        return
      }

      if (-not $seen.Add($clean)) {
        return
      }

      $remaining = $maxChars - $script:charCount
      if ($remaining -le 0) {
        $script:truncated = $true
        return
      }

      if ($clean.Length -gt $remaining) {
        $clean = $clean.Substring(0, $remaining)
        $script:truncated = $true
      }

      [void]$texts.Add($clean)
      $script:charCount += $clean.Length + 1
    }

    $documentType = [System.Windows.Automation.ControlType]::Document
    $editType = [System.Windows.Automation.ControlType]::Edit

    # Returns $true when the element's whole text was read, so its children can be skipped.
    function Read-ElementText {
      param($Element)

      Add-AccessibleText ([string](Get-Cached $Element $AE::NameProperty))
      Add-AccessibleText ([string](Get-Cached $Element ([System.Windows.Automation.ValuePattern]::ValueProperty)))

      $controlType = Get-Cached $Element $AE::ControlTypeProperty
      if ($controlType -eq $documentType -or $controlType -eq $editType) {
        try {
          $textPattern = $Element.GetCachedPattern([System.Windows.Automation.TextPattern]::Pattern)
          if ($textPattern) {
            $remaining = [Math]::Max(1, $maxChars - $script:charCount)
            Add-AccessibleText $textPattern.DocumentRange.GetText($remaining)
            return $true
          }
        } catch {
        }
      }
      return $false
    }

    $elementCount = 0
    $queue = New-Object "System.Collections.Generic.Queue[object]"
    $queue.Enqueue($targetWindow)
    while ($queue.Count -gt 0) {
      if ($script:truncated -or $elementCount -ge $maxElements) { break }
      if ($stopwatch.ElapsedMilliseconds -ge $timeBudgetMs) {
        $script:timedOut = $true
        break
      }

      $element = $queue.Dequeue()
      $elementCount++
      if (Get-Cached $element $AE::IsOffscreenProperty) { continue }

      $readWhole = $false
      try {
        $readWhole = Read-ElementText $element
      } catch {
      }
      if ($readWhole) { continue }

      try {
        $child = $walker.GetFirstChild($element, $cache)
        while ($child) {
          $queue.Enqueue($child)
          $child = $walker.GetNextSibling($child, $cache)
        }
      } catch {
      }
    }

    $joined = ($texts -join "`n").Trim()
    $isPartial = $script:truncated -or $script:timedOut
    if ($isPartial -and $joined -and -not $joined.EndsWith("[accessibility text truncated]")) {
      $joined = "$joined`n`n[accessibility text truncated]"
    }

    Write-Result @{
      text = $joined;
      windowTitle = $windowTitle;
      processId = $windowProcessId;
      elementCount = $elementCount;
      truncated = $isPartial;
      error = $null;
    }
  } catch {
    Write-Result @{
      text = "";
      windowTitle = "";
      processId = 0;
      elementCount = 0;
      truncated = $false;
      error = $_.Exception.Message;
    }
  }
}
