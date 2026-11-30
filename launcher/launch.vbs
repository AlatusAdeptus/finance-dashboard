' Finance dashboard launcher.
' Starts the server hidden (if it isn't already running) and opens the dashboard in its own window.
' Run with wscript.exe (no console). For testing: cscript //nologo launch.vbs /dry
'   /dry prints messages instead of showing message boxes, and prints the window command instead of opening it.
Option Explicit

Const TITLE = "Finance dashboard"
Const START_TIMEOUT_MS = 10000

Dim fso, sh, root, dryRun, i, port, APP_URL
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")

' Use the same port the server will use: PORT from the environment, otherwise 3000.
port = sh.ExpandEnvironmentStrings("%PORT%")
If port = "%PORT%" Or Not IsNumeric(port) Then port = "3000"
APP_URL = "http://127.0.0.1:" & port & "/"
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
  ' Remove the previous log so an old error can't be mistaken for this start's result.
  On Error Resume Next
  If fso.FileExists(LogPath()) Then fso.DeleteFile LogPath(), True
  Err.Clear
  On Error GoTo 0
  sh.CurrentDirectory = root
  sh.Run "cmd /c ""set AUTO_EXIT=1&& node server.js > ""logs\server.log"" 2>&1""", 0, False

  ' Measure real time: each Health() call can itself take ~2s while nothing is listening.
  Dim started, state, logText
  started = Timer
  Do
    WScript.Sleep 250
    state = Health()
    If state = "ours" Then Exit Sub
    logText = ReadLog()
    If InStr(logText, "Cannot start") > 0 Or InStr(logText, "Error") > 0 Then Exit Do
  Loop While ElapsedMs(started) < START_TIMEOUT_MS

  WScript.Sleep 300
  logText = ReadLog()
  If Trim(logText) = "" Then logText = "It didn't respond within " & (START_TIMEOUT_MS / 1000) & " seconds."
  Tell "The finance dashboard couldn't start:" & vbLf & vbLf & ErrorExcerpt(logText)
  WScript.Quit 1
End Sub

Function ElapsedMs(started)
  Dim secs
  secs = Timer - started
  If secs < 0 Then secs = secs + 86400 ' Timer wraps at midnight
  ElapsedMs = secs * 1000
End Function

' The useful part of the log: from the first "Cannot start" or "Error" line (two lines),
' otherwise the last few lines.
Function ErrorExcerpt(text)
  Dim lines, j, k, line, kept, n
  lines = Split(Replace(text, vbCr, ""), vbLf)
  For j = 0 To UBound(lines)
    If InStr(lines(j), "Cannot start") > 0 Or InStr(lines(j), "Error") > 0 Then
      kept = ""
      n = 0
      For k = j To UBound(lines)
        line = Trim(lines(k))
        If line <> "" Then
          If kept = "" Then kept = line Else kept = kept & vbLf & line
          n = n + 1
          If n >= 2 Then Exit For
        End If
      Next
      ErrorExcerpt = kept
      Exit Function
    End If
  Next
  ErrorExcerpt = LastLines(text, 5)
End Function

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
    Tell "Port " & port & " is being used by another program, so the finance dashboard can't start. Close that program and try again."
    WScript.Quit 1
  Case "none"
    StartServer
End Select
OpenWindow
