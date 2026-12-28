# Северная-12 · V43

[Скачать .bdengine одним файлом](https://deenfoool.github.io/severnaya-12-runtime/levels/v43/)

Для локальной сборки откройте папку с четырьмя частями в терминале.

Windows, командная строка cmd

```bat
copy /b station.001+station.002+station.003+station.004 Severnaya-12-v43-Station.bdengine
certutil -hashfile Severnaya-12-v43-Station.bdengine SHA256
```

Linux и macOS

```sh
cat station.001 station.002 station.003 station.004 > Severnaya-12-v43-Station.bdengine
shasum -a 256 Severnaya-12-v43-Station.bdengine
```

Размер 33 177 082 байта. SHA-256 `a4df2a884926e05db2e4fa8cb2567dd2b45790c0508d3b3e43e18f512338707a`.

