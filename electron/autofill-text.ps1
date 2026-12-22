# Ai.Intvra autofill: insert the latest answer into the user's focused field.
# User-triggered only (shortcut or Fill button). Never submits anything.
# Config arrives as JSON on stdin so long answers never hit the command line:
#   { text, mode: "focused" | "remembered", windowHandle, excludeProcessId, appName }
# Result is one JSON line: { ok, method, appended, error }
function Invoke-PhantomAutofill {
  $stopwatch = [System.Diagnostics.Stopwatch]::StartNew()

  function Write-Result {
    param([hashtable]$Result)
    $Result.durationMs = [int]$stopwatch.ElapsedMilliseconds
    $Result | ConvertTo-Json -Compress -Depth 4
  }

  try {
    $rawConfig = [Console]::In.ReadToEnd()
    if ([string]::IsNullOrWhiteSpace($rawConfig)) {
      Write-Result @{ ok = $false; method = $null; appended = $false; error = "No autofill payload was provided." }
      return
    }
    $config = $rawConfig | ConvertFrom-Json
    $answer = [string]$config.text
    if ([string]::IsNullOrWhiteSpace($answer)) {
      Write-Result @{ ok = $false; method = $null; appended = $false; error = "There is no answer to fill yet." }
      return
    }
    if ($answer.Length -gt 20000) { $answer = $answer.Substring(0, 20000) }
    $answer = $answer.TrimEnd()
    $mode = [string]$config.mode
    $excludeProcessId = 0
    if ($config.excludeProcessId) { $excludeProcessId = [int]$config.excludeProcessId }
    $appName = ""
    if ($config.appName) { $appName = [string]$config.appName }

    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes
    Add-Type -AssemblyName System.Windows.Forms
    $AE = [System.Windows.Automation.AutomationElement]
    $rootElement = $AE::RootElement
    $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
    $documentType = [System.Windows.Automation.ControlType]::Document
    $editType = [System.Windows.Automation.ControlType]::Edit

    if (-not ("PhantomWin32" -as [type])) {
      Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class PhantomWin32 {
  [DllImport("user32.dll")]
  public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")]
  public static extern bool IsWindow(IntPtr hWnd);
}
"@
    }

    function Test-OwnWindow {
      param($Element)
      if (-not $Element) { return $true }
      try {
        if ($excludeProcessId -gt 0 -and [int]$Element.Current.ProcessId -eq $excludeProcessId) {
          return $true
        }
      } catch {
        return $true
      }
      return $false
    }

    function Test-PasswordField {
      param($Element)
      try {
        return [bool]$Element.GetCurrentPropertyValue($AE::IsPasswordProperty)
      } catch {
        return $false
      }
    }

    function Get-EditableInfo {
      param($Element)
      $info = @{
        editable = $false
        valuePattern = $null
        existingText = ""
        readOnly = $false
      }
      if (-not $Element) { return $info }
      try {
        $controlType = $Element.Current.ControlType
        $pattern = $null
        if ($Element.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$pattern)) {
          $info.valuePattern = $pattern
          $info.readOnly = [bool]$pattern.Current.IsReadOnly
          $info.existingText = [string]$pattern.Current.Value
          if (-not $info.readOnly) { $info.editable = $true }
        }
        if (-not $info.editable -and ($controlType -eq $editType -or $controlType -eq $documentType)) {
          # Rich text / contenteditable surfaces often expose TextPattern but
          # no writable ValuePattern; paste can still insert into them.
          $textPattern = $null
          if ($Element.TryGetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern, [ref]$textPattern)) {
            try {
              $info.existingText = [string]$textPattern.DocumentRange.GetText(20000)
            } catch {}
            $info.editable = -not $info.readOnly
          } elseif ($controlType -eq $editType) {
            $info.editable = $true
          }
        }
      } catch {
      }
      return $info
    }

    function Find-FirstEditable {
      param($Window)
      $queue = New-Object "System.Collections.Generic.Queue[object]"
      $queue.Enqueue($Window)
      $visited = 0
      while ($queue.Count -gt 0 -and $visited -lt 800) {
        $element = $queue.Dequeue()
        $visited++
        try {
          if (-not $element.Current.IsOffscreen -and -not (Test-PasswordField $element)) {
            $info = Get-EditableInfo $element
            if ($info.editable) { return $element }
          }
          $child = $walker.GetFirstChild($element)
          while ($child) {
            $queue.Enqueue($child)
            $child = $walker.GetNextSibling($child)
          }
        } catch {
        }
      }
      return $null
    }

    $target = $null
    if ($mode -eq "remembered") {
      $handle = 0
      if ($config.windowHandle) { $handle = [int]$config.windowHandle }
      if ($handle -le 0 -or -not [PhantomWin32]::IsWindow([IntPtr]$handle)) {
        Write-Result @{ ok = $false; method = $null; appended = $false; error = "No remembered target window. Click into the field and press Ctrl+Shift+F instead." }
        return
      }
      [void][PhantomWin32]::SetForegroundWindow([IntPtr]$handle)
      Start-Sleep -Milliseconds 300
      try { $target = $AE::FocusedElement } catch {}
      if (-not $target -or (Test-OwnWindow $target) -or -not (Get-EditableInfo $target).editable) {
        # Focus did not land in a field; find the first editable field in
        # the remembered window and focus it explicitly.
        try {
          $windowElement = $AE::FromHandle([IntPtr]$handle)
          if ($windowElement -and -not (Test-OwnWindow $windowElement)) {
            $field = Find-FirstEditable $windowElement
            if ($field) {
              try { $field.SetFocus() } catch {}
              Start-Sleep -Milliseconds 150
              $target = $field
            }
          }
        } catch {
        }
      }
    } else {
      try { $target = $AE::FocusedElement } catch {}
    }

    if (-not $target) {
      Write-Result @{ ok = $false; method = $null; appended = $false; error = "No focused field was found. Click into the answer field, then press Ctrl+Shift+F." }
      return
    }
    if (Test-OwnWindow $target) {
      Write-Result @{ ok = $false; method = $null; appended = $false; error = "The focused field is inside Ai.Intvra. Click into the field in the other app first." }
      return
    }
    if (Test-PasswordField $target) {
      Write-Result @{ ok = $false; method = $null; appended = $false; error = "Refused to fill a password field." }
      return
    }

    $info = Get-EditableInfo $target
    if (-not $info.editable) {
      Write-Result @{ ok = $false; method = $null; appended = $false; error = "The focused element is not an editable text field. Click into the answer field, then press Ctrl+Shift+F." }
      return
    }

    $existing = [string]$info.existingText
    $appended = -not [string]::IsNullOrWhiteSpace($existing)
    # Append after existing user text instead of destroying it; replace only
    # when the field is empty.
    $finalText = if ($appended) { $existing.TrimEnd() + "`r`n" + $answer } else { $answer }
    $pasteText = if ($appended) { "`r`n" + $answer } else { $answer }

    if ($info.valuePattern) {
      try {
        $info.valuePattern.SetValue($finalText)
        Write-Result @{ ok = $true; method = "value"; appended = $appended; error = $null }
        return
      } catch {
        # Fall through to clipboard paste.
      }
    }

    # Clipboard paste fallback (rich text, contenteditable, code editors).
    # Save and restore the user's clipboard around the paste.
    $previousClipboard = $null
    $hadClipboardText = $false
    try {
      if ([System.Windows.Forms.Clipboard]::ContainsText()) {
        $previousClipboard = [System.Windows.Forms.Clipboard]::GetText()
        $hadClipboardText = $true
      }
    } catch {
    }
    try {
      try { $target.SetFocus() } catch {}
      Start-Sleep -Milliseconds 120
      [System.Windows.Forms.Clipboard]::SetText($pasteText)
      [System.Windows.Forms.SendKeys]::SendWait("^v")
      Start-Sleep -Milliseconds 350
    } finally {
      try {
        if ($hadClipboardText -and $null -ne $previousClipboard) {
          [System.Windows.Forms.Clipboard]::SetText($previousClipboard)
        } else {
          [System.Windows.Forms.Clipboard]::Clear()
        }
      } catch {
      }
    }
    Write-Result @{ ok = $true; method = "paste"; appended = $appended; error = $null }
  } catch {
    Write-Result @{ ok = $false; method = $null; appended = $false; error = $_.Exception.Message }
  }
}
