!macro customInit
  ; Ensure any running Vesper instance closes cleanly before installing/updating
  nsExec::ExecToLog 'taskkill /F /IM "Vesper.exe" /T'
!macroend

!macro customInstall
  ; Register Clean Start Menu & Desktop shortcut metadata
  DetailPrint "Finalizing Vesper workspace..."
!macroend
