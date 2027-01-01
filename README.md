# Годовая Библия — Android-приложение

Простое приложение: каждый день подтягивает аудиоглавы плана чтения с bible.by, скачивает на телефон для офлайн-прослушивания с репитом.

## Файлы
- `www/` — веб-интерфейс (HTML/JS/CSS)
- `capacitor.config.json` — конфиг Capacitor
- `android/` — создаётся командой `npx cap add android`

## Сборка APK (автоматическая, GitHub Actions)
Локальное окружение (Node.js, Android Studio) **не требуется** — APK собирается автоматически:
1. Любой push в репозиторий запускает workflow `.github/workflows/build.yml`.
2. Откройте вкладку **Actions** в репозитории → последний зелёный запуск.
3. Внизу страницы в разделе **Artifacts** скачайте `godovaya-bibliya-debug-apk` (это zip, внутри `app-debug.apk`).
4. Установите APK на телефон, разрешив установку из неизвестных источников.

Запустить сборку вручную можно кнопкой **Run workflow** (вкладка Actions → Build APK).

## Локальная сборка (необязательно)
Если хотите собирать на своём компьютере: установите Node.js LTS, JDK 21 и Android SDK, затем:
```
npm install @capacitor/core@8 @capacitor/cli@8 @capacitor/android@8 @capacitor/filesystem@7
npx cap add android
npx cap sync android
cd android && .\gradlew assembleDebug
```
Готовый APK: `android\app\build\outputs\apk\debug\app-debug.apk`.

## Как работает
- При запуске открывается страница сегодняшнего дня плана (`bible.by/plan/main/MM/DD/`), парсятся аудио-ссылки.
- Кнопка «Скачать» сохраняет mp3 в память телефона (папка `1YearBible` в Documents).
- Скачанные главы помечены «офлайн» и играются без интернета.
- Плеер: play/pause, вперёд/назад, режим повтора (выкл / повтор списка / повтор одного трека).
- Стрелки ‹ › в шапке — переключение дня.
