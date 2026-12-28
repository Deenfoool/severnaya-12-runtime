# Северная-12 · V44

[Скачать .bdengine одним файлом](https://deenfoool.github.io/severnaya-12-runtime/levels/v44/)

Для локальной сборки откройте папку с четырьмя частями в терминале.

Windows, командная строка cmd

```bat
copy /b station.001+station.002+station.003+station.004 Severnaya-12-v44-Station.bdengine
certutil -hashfile Severnaya-12-v44-Station.bdengine SHA256
```

Linux и macOS

```sh
cat station.001 station.002 station.003 station.004 > Severnaya-12-v44-Station.bdengine
shasum -a 256 Severnaya-12-v44-Station.bdengine
```

Размер 33 466 575 байт. SHA-256 `c549bdbd04d53a5a68d8668196128fcfa88cc2fb29023bfae02388efde3ce7a0`.
