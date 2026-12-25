# Сторонние лицензии runtime-зависимостей

Проверены runtime-зависимости из `package-lock.json`, Android-зависимость из `android/app/build.gradle` и модели, которые приложение скачивает по URL из `LocalVoiceAnalyzer.java`. Android Gradle Plugin и Gradle wrapper являются инструментами сборки и в runtime-список не включены.

## Зафиксированные версии и лицензии

| Источник | Компоненты | Лицензия по опубликованным метаданным |
| --- | --- | --- |
| npm, 22 пакета | `ansi-regex@5.0.1`, `ansi-styles@4.3.0`, `camelcase@5.3.1`, `color-convert@2.0.1`, `color-name@1.1.4`, `decamelize@1.2.0`, `dijkstrajs@1.0.3`, `emoji-regex@8.0.0`, `find-up@4.1.0`, `is-fullwidth-code-point@3.0.0`, `locate-path@5.0.0`, `p-limit@2.3.0`, `p-locate@4.0.0`, `p-try@2.2.0`, `path-exists@4.0.0`, `pngjs@5.0.0`, `qrcode@1.5.4`, `require-directory@2.1.1`, `string-width@4.2.3`, `strip-ansi@6.0.1`, `wrap-ansi@6.2.0`, `yargs@15.4.1` | MIT |
| npm, 7 пакетов | `cliui@6.0.0`, `get-caller-file@2.0.5`, `require-main-filename@2.0.0`, `set-blocking@2.0.0`, `which-module@2.0.1`, `y18n@4.0.3`, `yargs-parser@18.1.3` | ISC |
| Maven runtime dependency | `com.alphacephei:vosk-android:0.3.75` | Apache-2.0 |
| Maven transitive runtime dependency | `net.java.dev.jna:jna:5.18.1` | Apache-2.0 **OR** LGPL-2.1-or-later; для этого приложения можно выбрать Apache-2.0 |
| Runtime model archive | `vosk-model-small-ru-0.22.zip` | Apache-2.0 |
| Runtime model archive | `vosk-model-spk-0.4.zip` | Apache-2.0 |

`package-lock.json` содержит 29 npm-пакетов и их поля `license`. Все 29 установленных пакетов были сопоставлены с точными версиями lock-файла, а их оригинальные `LICENSE`/`LICENCE`/`COPYING`-файлы включены в notices текущей product-ветки. Для `emoji-regex@8.0.0` исходный файл называется `LICENSE-MIT.txt`. Генератор уведомлений проверяет, что у каждого runtime-пакета есть такой файл, и тест синхронизации сравнивает копии для APK и контейнера. npm описывает поле `license` как способ объявить лицензию пакета в `package.json` ([документация npm](https://docs.npmjs.com/cli/v11/configuring-npm/package-json#license)).

Gradle объявляет только `com.alphacephei:vosk-android:0.3.75`. Опубликованные [POM](https://repo.maven.apache.org/maven2/com/alphacephei/vosk-android/0.3.75/vosk-android-0.3.75.pom) и [Gradle module metadata](https://repo.maven.apache.org/maven2/com/alphacephei/vosk-android/0.3.75/vosk-android-0.3.75.module) указывают Apache 2.0 и одну runtime-транзитивную зависимость JNA `5.18.1`; дополнительные транзитивные зависимости JNA в его опубликованном [POM](https://repo.maven.apache.org/maven2/net/java/dev/jna/jna/5.18.1/jna-5.18.1.pom) не объявлены. Файл [`LICENSE` JNA для версии 5.18.1](https://github.com/java-native-access/jna/blob/5.18.1/LICENSE) прямо задаёт SPDX-выражение `Apache-2.0 OR LGPL-2.1-or-later`.

Встроенная Android-логика ссылается на два ZIP-архива по официальному домену Vosk. Каталог моделей Vosk указывает Apache 2.0 для [русской малой модели](https://alphacephei.com/vosk/models#model-list) и [модели идентификации диктора](https://alphacephei.com/vosk/models#speaker-identification-model). Оба архива загружены с этих URL и сверены с закреплёнными в приложении SHA-256. Русский архив содержит `README`, а speaker-архив — `README.txt`; ни один не содержит файл `LICENSE`, `NOTICE` или `COPYING`. `README.txt` speaker-модели описывает её происхождение из Kaldi recipe и перечисляет обучающие корпусы, включая LDC; для лицензии самого опубликованного архива источником остаётся каталог Vosk. Код загружает архивы на устройство во время работы, поэтому сами ZIP-файлы сейчас не являются ресурсами исходного репозитория или APK.

## Что приложить при распространении

Если распространяется сборка, содержащая эти runtime-компоненты, практичный вариант — единый файл `THIRD_PARTY_NOTICES.txt` или экран лицензий с текстами лицензий и исходными copyright/permission notices каждого включённого пакета. MIT требует сохранять copyright notice и permission notice во всех копиях или существенных частях ПО ([текст MIT](https://opensource.org/license/mit)); ISC требует включать copyright notice и permission notice во все копии ([текст ISC](https://opensource.org/license/isc)). Для всех пакетов MIT/ISC нужно получить исходные notices из их лицензий точных опубликованных версий, поскольку lock-файл хранит только идентификатор лицензии.

Apache-2.0 требует передавать получателям копию лицензии и сохранять применимые сведения из `NOTICE`, если такой файл поставляется с работой. Отдельное имя файла `THIRD_PARTY_NOTICES.txt` лицензия не предписывает. В качестве источников доступны [официальный текст Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0) и [файл `COPYING` Vosk API](https://github.com/alphacep/vosk-api/blob/master/COPYING). Для JNA здесь следует фиксировать выбранную лицензию Apache-2.0. Если модельные ZIP-архивы будут включены в дистрибутив или распространяться через зеркало проекта, к ним также следует приложить копию Apache-2.0.

В product-ветке созданы `THIRD_PARTY_NOTICES.txt` и его копия для Android APK. Они содержат тексты лицензий всех 29 npm runtime-пакетов, уведомление JNA и полный текст Apache-2.0 для Vosk Android и обеих моделей. Dockerfile включает notices в образ, а экран подключения Android-приложения показывает их по D-pad-кнопке «Лицензии сторонних компонентов». Команда `npm run licenses:check` проверяет, что root- и APK-копии синхронны с текущим `package-lock.json`. Заголовки лицензии в Gradle wrapper относятся к инструментам сборки и не заменяют notices runtime-пакетов.

## Ограничения проверки

- Maven AAR-файлы `vosk-android-0.3.75` и `jna-5.18.1` проверены по официальным Maven Central URL. В них не найдено файлов `LICENSE`, `NOTICE` или `COPYING`; Vosk AAR содержит только `META-INF/com/android/build/gradle/aar-metadata.properties` в `META-INF`. POM и Gradle metadata Vosk не предоставляют полный SBOM встроенных native-библиотек AAR, поэтому нельзя подтвердить отсутствие иных сторонних компонентов, требующих атрибуции.
- Лицензии npm были взяты из установленных пакетов и сопоставлены с lock-файлом. Проверка не делает независимую повторную загрузку всех 29 npm tarball из registry.
