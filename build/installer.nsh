; Разрешаем Крайсу входящие соединения в частных и доменных сетях.
!macro customInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Kreis"'
  nsExec::Exec 'netsh advfirewall firewall add rule name="Kreis" dir=in action=allow program="$INSTDIR\Kreis.exe" enable=yes profile=private,domain'
!macroend
!macro customUnInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Kreis"'
!macroend
