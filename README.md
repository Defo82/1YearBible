# Годовая Библия — Android-приложение

Простое приложение: каждый день подтягивает аудиоглавы плана чтения с bible.by, скачивает на телефон для офлайн-прослушивания с репитом.

## Файлы
- `www/` — веб-интерфейс (HTML/JS/CSS)
- `capacitor.config.json` — конфиг Capacitor
- `android/` — создаётся командой `npx cap add android`

## Сборка APK (один раз установить окружение)
1. Установите [Node.js LTS](https://nodejs.org), [JDK 17](https://adoptium.net) и [Android Studio](https://developer.android.com/studio) (или только Android SDK cmdline-tools; API 34).
2. В папке проекта:
   ```
   npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/filesystem
   npx cap init  (уже сделано — capacitor.config.json готов)
   npx cap add android
   npx cap sync android
   cd android && .\gradlew assembleDebug
   ```
3. Готовый APK: `android\app\build\outputs\apk\debug\app-debug.apk` — установите на телефон.

## Как работает
- При запуске открывается страница сегодняшнего дня плана (`bible.by/plan/main/MM/DD/`), парсятся аудио-ссылки.
- Кнопка «Скачать» сохраняет mp3 в память телефона (папка `1YearBible` в Documents).
- Скачанные главы помечены «офлайн» и играются без интернета.
- Плеер: play/pause, вперёд/назад, режим повтора (выкл / повтор списка / повтор одного трека).
- Стрелки ‹ › в шапке — переключение дня.
