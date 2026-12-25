Option Explicit

Dim fso, shell, base, pythonw, node
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

base = fso.GetParentFolderName(WScript.ScriptFullName)
pythonw = shell.ExpandEnvironmentStrings("%USERPROFILE%") & "\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\pythonw.exe"
If Not fso.FileExists(pythonw) Then
  pythonw = "pythonw.exe"
End If

node = shell.ExpandEnvironmentStrings("%USERPROFILE%") & "\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
If fso.FileExists(node) Then
  shell.Environment("Process")("QH_NODE") = node
End If

shell.CurrentDirectory = base
On Error Resume Next
shell.Run """" & pythonw & """ """ & base & "\desktop\widget.py""", 0, False
If Err.Number <> 0 Then
  MsgBox "Unable to start the Quark Hunter desktop widget. Run the .cmd launcher once to see the error, or make sure Python 3.12 is available.", 16, "Quark Hunter"
End If
