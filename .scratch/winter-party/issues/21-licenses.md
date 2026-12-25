# Какие уведомления о лицензиях нужны для распространения

```text
Type: research
Label: wayfinder:research
Status: resolved
Assignee: guility
Blocked by:
```

[Новогодняя игра с Алисой на Android-телевизоре](../map.md)

## Question

Какие license texts и атрибуции нужно приложить к точным runtime-зависимостям проекта: npm runtime-пакетам, Vosk Android AAR, его JNA-зависимости и моделям, скачиваемым на телефон? Проверить метаданные и состав доступных архивов, определить расхождения и подготовить проверяемый способ включить notices в APK и контейнер.

## Answer

В lock-файле закреплены 29 npm runtime-пакетов: 22 MIT и 7 ISC. Оригинальные `LICENSE`/`LICENCE`/`COPYING` тексты установленных версий включены в notices. Для `emoji-regex` лицензия называется `LICENSE-MIT.txt`.

Maven POM для `com.alphacephei:vosk-android:0.3.75` заявляет Apache-2.0 и transitive JNA 5.18.1. JNA публикует `Apache-2.0 OR LGPL-2.1-or-later`; для приложения выбран Apache-2.0. Оба AAR скачаны из Maven Central и просмотрены как zip-архивы. В них не нашлось файлов `LICENSE`, `NOTICE` или `COPYING`. AAR Vosk содержит в `META-INF` только `aar-metadata.properties`.

Официальный каталог Vosk указывает Apache-2.0 для `vosk-model-small-ru-0.22` и `vosk-model-spk-0.4`. Архивы загружены по URL из приложения, совпали с закреплёнными SHA-256 и не содержат `LICENSE`, `NOTICE` или `COPYING`. Они содержат README. README модели диктора указывает происхождение из Kaldi recipe и перечисляет обучающие корпуса, включая LDC. Для лицензии распространяемого модельного архива основным подтверждением остаётся каталог Vosk.

Полные npm notices и Apache-2.0 приложены в [`THIRD_PARTY_NOTICES.txt`](../../../THIRD_PARTY_NOTICES.txt) и Android asset `third-party-notices.txt`. Dockerfile копирует notices в контейнер. `npm run licenses:check` проверяет синхронность обоих файлов с lock-файлом. Экран подключения Android-приложения открывает notices кнопкой «Лицензии сторонних компонентов».

Подробные ссылки, точные версии, размеры и ограничения описаны в [отчёте по лицензиям](https://github.com/guility/AliceVoiceTrivia/blob/research/third-party-licenses/docs/research/third-party-licenses.md).

## Implementation update

`npm run check` проходит 63 теста, включая проверку генератора notices. Образ контейнера повторно собран, `/api/health` и HTTPS QR-ссылки проверены; `THIRD_PARTY_NOTICES.txt` присутствует в контейнере и составляет 43 080 байт. Копии notices для корня и APK совпадают по SHA-256. Сборка APK по-прежнему ожидает Android SDK packages и явное принятие их лицензий.
