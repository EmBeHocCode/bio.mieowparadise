$ErrorActionPreference = 'Stop'
$env:BIO_ADMIN_DATA = 'C:\ProgramData\MeowBioAdmin'
$env:BIO_ADMIN_ORIGIN = 'https://bio-admin.mieowparadise.io.vn'
$env:BIO_PUBLIC_BASE = 'https://bio.mieowparadise.io.vn/'
$env:BIO_ADMIN_PORT = '9108'
Set-Location -LiteralPath 'C:\Apps\MeowBioAdmin\current'
# Dedicated task account has modify access to data and read access to code only.
& 'C:\Program Files\nodejs\node.exe' 'server/admin/server.mjs' *>> 'C:\ProgramData\MeowBioAdmin\service.log'
exit $LASTEXITCODE
