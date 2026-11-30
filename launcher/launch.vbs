' Finance dashboard launcher.
' Starts the server hidden (if it isn't already running) and opens the dashboard in its own window.
' Run with wscript.exe (no console). For testing: cscript //nologo launch.vbs /dry
'   /dry prints messages instead of showing message boxes, and prints the window command instead of opening it.
Option Explicit

Const APP_URL = "http://127.0.0.1:3000/"
Const TITLE = "Finance dashboard"
Const START_TIMEOUT_MS = 10000

Dim fso, sh, root, dryRun, i
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
dryRun = False
For i = 0 To WScript.Arguments.Count - 1
  If LCase(WScript.Arguments(i)) = "/dry" Then dryRun = True
Next

Sub Tell(msg)
  If dryRun Then
    WScript.Echo "MESSAGE: " & msg
  Else
    MsgBox msg, vbExclamation, TITLE
  End If
End Sub

' "ours" = this app answered, "other" = something else is on the port, "none" = nothing is listening.
Function Health()
  Dim http
  On Error Resume Next
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  http.setTimeouts 1000, 1000, 1000, 1000
  http.open "GET", APP_URL & "api/health", False
  http.send
  If Err.Number <> 0 Then
    Err.Clear
    Health = "none"
    Exit Function
  End If
  On Error GoTo 0
  If http.status = 200 And InStr(http.responseText, """app"":""finance-dashboard""") > 0 Then
    Health = "ours"
  Else
    Health = "other"
  End If
End Function

Function LogPath()
  LogPath = root & "\logs\server.log"
End Function

Function ReadLog()
  ReadLog = ""
  If Not fso.FileExists(LogPath()) Then Exit Function
  On Error Resume Next
  Dim f
  Set f = fso.OpenTextFile(LogPath(), 1)
  If Err.Number = 0 Then
    If Not f.AtEndOfStream Then ReadLog = f.ReadAll
    f.Close
  End If
  Err.Clear
End Function

Function LastLines(text, count)
  Dim lines, kept, n, j, line
  lines = Split(Replace(text, vbCr, ""), vbLf)
  kept = ""
  n = 0
  For j = UBound(lines) To 0 Step -1
    line = Trim(lines(j))
    If line <> "" Then
      If kept = "" Then kept = line Else kept = line & vbLf & kept
      n = n + 1
      If n >= count Then Exit For
    End If
  Next
  LastLines = kept
End Function

Sub StartServer()
  If sh.Run("cmd /c where node >nul 2>nul", 0, True) <> 0 Then
    Tell "Node.js was not found. Install it from nodejs.org, then try again."
    WScript.Quit 1
  End If
  If Not fso.FolderExists(root & "\logs") Then fso.CreateFolder root & "\logs"
  sh.CurrentDirectory = root
  sh.Run "cmd /c ""set AUTO_EXIT=1&& node server.js > ""logs\server.log"" 2>&1""", 0, False

  Dim waited, state, logText
  waited = 0
  Do
    WScript.Sleep 250
    waited = waited + 250
    state = Health()
    If state = "ours" Then Exit Sub
    logText = ReadLog()
    If InStr(logText, "Cannot start") > 0 Or InStr(logText, "Error") > 0 Then Exit Do
  Loop While waited < START_TIMEOUT_MS

  WScript.Sleep 300
  Tell "The finance dashboard couldn't start:" & vbLf & vbLf & LastLines(ReadLog(), 5)
  WScript.Quit 1
End Sub

Sub OpenWindow()
  Dim candidates, c, edge
  candidates = Array( _
    sh.ExpandEnvironmentStrings("%ProgramFiles(x86)%") & "\Microsoft\Edge\Application\msedge.exe", _
    sh.ExpandEnvironmentStrings("%ProgramFiles%") & "\Microsoft\Edge\Application\msedge.exe")
  edge = ""
  For Each c In candidates
    If edge = "" And fso.FileExists(c) Then edge = c
  Next
  If dryRun Then
    If edge <> "" Then WScript.Echo "OPEN: """ & edge & """ --app=" & APP_URL Else WScript.Echo "OPEN: " & APP_URL
    Exit Sub
  End If
  If edge <> "" Then
    sh.Run """" & edge & """ --app=" & APP_URL, 1, False
  Else
    sh.Run APP_URL, 1, False
  End If
End Sub

Select Case Health()
  Case "other"
    Tell "Port 3000 is being used by another program, so the finance dashboard can't start. Close that program and try again."
    WScript.Quit 1
  Case "none"
    StartServer
End Select
OpenWindow
