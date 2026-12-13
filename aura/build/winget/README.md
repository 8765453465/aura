# Publishing Aura to winget

1. Run `npm run dist`, then upload `dist/Aura-Setup-<version>.exe` to a GitHub release.
2. In all three files, set `PackageVersion` and replace `YOUR-GITHUB-USER`.
3. Put the installer's hash in `InstallerSha256`: `(Get-FileHash dist\Aura-Setup-0.1.0.exe).Hash`
4. Check them: `winget validate --manifest build\winget`
5. Submit them to https://github.com/microsoft/winget-pkgs under `manifests/a/Aura/Aura/<version>/`
   (or run `wingetcreate submit build\winget`).

After that, anyone can install Aura with `winget install Aura.Aura`.
