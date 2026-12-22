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
    $cache.Add($AE::BoundingRectangleProperty)
    $cache.Add($AE::NativeWindowHandleProperty)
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
      # Only the app's own exact window title is excluded; a browser page or
      # document that merely mentions Ai.Intvra must still be readable.
      if (
        -not [string]::IsNullOrWhiteSpace($excludedTitleFragment) -and
        $title.Trim().Equals($excludedTitleFragment.Trim(), [System.StringComparison]::OrdinalIgnoreCase)
      ) {
        return $false
      }
      return $true
    }

    $script:focusedElement = $null
    function Get-TargetWindow {
      # The top-level ancestor of the focused element is the foreground window.
      try {
        $element = $AE::FocusedElement
        $script:focusedElement = $element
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
    $windowHandle = 0
    try { $windowHandle = [int](Get-Cached $targetWindow $AE::NativeWindowHandleProperty) } catch {}
    $windowBounds = $null
    try {
      $rect = Get-Cached $targetWindow $AE::BoundingRectangleProperty
      if ($rect -and -not $rect.IsEmpty) {
        $windowBounds = @{
          x = [int]$rect.X; y = [int]$rect.Y
          width = [int]$rect.Width; height = [int]$rect.Height
        }
      }
    } catch {}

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

    # Priority traversal: document/edit/text content first, large panes next,
    # generic elements after that, and navigation chrome (menus, toolbars,
    # tabs, buttons) last, so the element/time/char budgets are spent on the
    # main content instead of the window frame around it.
    $textType = [System.Windows.Automation.ControlType]::Text
    $paneType = [System.Windows.Automation.ControlType]::Pane
    $groupType = [System.Windows.Automation.ControlType]::Group
    $chromeTypes = @(
      [System.Windows.Automation.ControlType]::Menu,
      [System.Windows.Automation.ControlType]::MenuBar,
      [System.Windows.Automation.ControlType]::MenuItem,
      [System.Windows.Automation.ControlType]::ToolBar,
      [System.Windows.Automation.ControlType]::Tab,
      [System.Windows.Automation.ControlType]::TabItem,
      [System.Windows.Automation.ControlType]::Button,
      [System.Windows.Automation.ControlType]::TitleBar,
      [System.Windows.Automation.ControlType]::StatusBar,
      [System.Windows.Automation.ControlType]::ScrollBar
    )

    function Get-ElementPriority {
      param($Element)
      $controlType = Get-Cached $Element $AE::ControlTypeProperty
      if ($controlType -eq $documentType -or $controlType -eq $editType -or $controlType -eq $textType) {
        return 0
      }
      if ($chromeTypes -contains $controlType) { return 3 }
      if ($controlType -eq $paneType -or $controlType -eq $groupType) {
        try {
          $rect = Get-Cached $Element $AE::BoundingRectangleProperty
          if ($rect -and ($rect.Width * $rect.Height) -ge 120000) { return 1 }
        } catch {}
        return 2
      }
      return 2
    }

    $buckets = @(
      (New-Object "System.Collections.Generic.Queue[object]"),
      (New-Object "System.Collections.Generic.Queue[object]"),
      (New-Object "System.Collections.Generic.Queue[object]"),
      (New-Object "System.Collections.Generic.Queue[object]")
    )
    $visited = New-Object "System.Collections.Generic.HashSet[string]"
    function Add-ToBucket {
      param($Element)
      if (-not $Element) { return }
      try {
        $runtimeId = ($Element.GetRuntimeId() -join ".")
        if ($runtimeId -and -not $visited.Add($runtimeId)) { return }
      } catch {}
      $buckets[(Get-ElementPriority $Element)].Enqueue($Element)
    }

    # Seed with the focused element subtree first (where the user is looking),
    # then the whole window. Dedupe by RuntimeId prevents double reads.
    if ($script:focusedElement) {
      try {
        $focusedTop = $script:focusedElement
        $cursor = $script:focusedElement
        while ($cursor -and -not $cursor.Equals($rootElement)) {
          $focusedTop = $cursor
          $cursor = $walker.GetParent($cursor)
        }
        if ($focusedTop -and $focusedTop.Equals($targetWindow)) {
          $buckets[0].Enqueue($script:focusedElement.GetUpdatedCache($cache))
          try {
            $runtimeId = ($script:focusedElement.GetRuntimeId() -join ".")
            if ($runtimeId) { [void]$visited.Add($runtimeId) }
          } catch {}
        }
      } catch {}
    }
    Add-ToBucket $targetWindow

    $elementCount = 0
    while ($true) {
      if ($script:truncated -or $elementCount -ge $maxElements) { break }
      if ($stopwatch.ElapsedMilliseconds -ge $timeBudgetMs) {
        $script:timedOut = $true
        break
      }
      $element = $null
      foreach ($bucket in $buckets) {
        if ($bucket.Count -gt 0) { $element = $bucket.Dequeue(); break }
      }
      if (-not $element) { break }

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
          Add-ToBucket $child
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
      windowHandle = $windowHandle;
      bounds = $windowBounds;
      charCount = $joined.Length;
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

# Lightweight target-window lookup (bounds/title/handle) for cropped capture
# and remembered autofill targets, without walking the whole UIA tree.
function Invoke-PhantomTargetWindow {
  param(
    [Parameter(Mandatory = $true)]
    [string]$ConfigJson
  )

  try {
    $config = $ConfigJson | ConvertFrom-Json
    $excludeProcessIds = New-Object "System.Collections.Generic.HashSet[int]"
    if ($config.excludeProcessId) {
      [void]$excludeProcessIds.Add([int]$config.excludeProcessId)
    }
    $appName = ""
    if ($config.appName) { $appName = [string]$config.appName }

    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes
    $AE = [System.Windows.Automation.AutomationElement]
    $rootElement = $AE::RootElement
    $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker

    function Test-TargetCandidate {
      param($Element)
      if (-not $Element) { return $false }
      try {
        if ($excludeProcessIds.Contains([int]$Element.Current.ProcessId)) { return $false }
        if ($Element.Current.IsOffscreen) { return $false }
        $title = [string]$Element.Current.Name
        if ([string]::IsNullOrWhiteSpace($title)) { return $false }
        if ($appName -and $title.Trim().Equals($appName.Trim(), [System.StringComparison]::OrdinalIgnoreCase)) {
          return $false
        }
        return $true
      } catch {
        return $false
      }
    }

    $target = $null
    try {
      $element = $AE::FocusedElement
      $topLevel = $null
      while ($element -and -not $element.Equals($rootElement)) {
        $topLevel = $element
        $element = $walker.GetParent($element)
      }
      if ($topLevel -and (Test-TargetCandidate $topLevel)) { $target = $topLevel }
    } catch {
    }

    if (-not $target) {
      $window = $walker.GetFirstChild($rootElement)
      while ($window) {
        if (Test-TargetCandidate $window) { $target = $window; break }
        $window = $walker.GetNextSibling($window)
      }
    }

    if (-not $target) {
      @{ found = $false; error = "No active external window was found." } |
        ConvertTo-Json -Compress -Depth 4
      return
    }

    $rect = $target.Current.BoundingRectangle
    @{
      found = $true;
      windowTitle = [string]$target.Current.Name;
      processId = [int]$target.Current.ProcessId;
      windowHandle = [int]$target.Current.NativeWindowHandle;
      bounds = @{
        x = [int]$rect.X; y = [int]$rect.Y
        width = [int]$rect.Width; height = [int]$rect.Height
      };
      error = $null;
    } | ConvertTo-Json -Compress -Depth 4
  } catch {
    @{ found = $false; error = $_.Exception.Message } |
      ConvertTo-Json -Compress -Depth 4
  }
}
