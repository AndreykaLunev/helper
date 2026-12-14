# Playbook: Jenkins CI (Часть 1 + Часть 2)

> **Обозначения:** `<login>` — твой логин; `<repo1>` — исходный репозиторий Части 1; `<fork-exe-repo>` — форк для `.exe`; `<fork-maven-repo>` — форк для Javadoc; `<JENKINS_URL>` — адрес Jenkins; `<main-class>` — полное имя класса с `public static void main`, например `org.example.Main`.
>
> **Две вкладки терминала:** все команды приведены для **🍏 macOS** и **🐧 Alt Linux**. Интерфейс Jenkins одинаковый для обеих ОС и везде указан на английском.

<details open>
<summary>🍏 Вкладка 1 — macOS</summary>

```bash
# JDK 17 (если ещё не установлен)
brew install --cask temurin@17
export JAVA_HOME=$(/usr/libexec/java_home -v 17)
export PATH="$JAVA_HOME/bin:$PATH"
java -version
javac -version
git --version
```

</details>

<details>
<summary>🐧 Вкладка 2 — Alt Linux</summary>

```bash
sudo apt-get update
sudo apt-get install -y java-17-openjdk-devel git
# если пакет не найден: apt-cache search openjdk | grep -i 17
export JAVA_HOME=$(dirname "$(dirname "$(readlink -f "$(command -v javac)")")")
export PATH="$JAVA_HOME/bin:$PATH"
java -version
javac -version
git --version
```

</details>

---

## Шаг 0. Подготовка Jenkins

### [Терминал / Код]
Отдельные команды не нужны — проверь версию Java и наличие Git.

### [Интерфейс Jenkins]

```text
Manage Jenkins → Plugins → Available plugins
(в старых версиях: Manage Jenkins → Manage Plugins → Available)

┌──────────────────────────────────────────────────────────┐
│ Search: [ gradle / jacoco / maven / javadoc ]            │
│                                                          │
│ [x] Gradle Plugin                                        │
│ [x] JaCoCo Plugin                                        │
│ [x] Maven Integration Plugin                             │
│ [x] Javadoc Plugin                                       │
│ [x] JUnit Plugin (обычно уже установлен — проверь)       │
│                                                          │
│ [ Install without restart ]                              │
└──────────────────────────────────────────────────────────┘

Manage Jenkins → Tools
(в старых версиях: Manage Jenkins → Global Tool Configuration)

JDK:
  [ Add JDK ]
  Name:      [ jdk17 ]
  JAVA_HOME: [ /путь/к/jdk-17 ]   ← узнать: echo $JAVA_HOME

Maven:
  [ Add Maven ]
  Name:    [ maven3 ]
  Version: [ 3.9.x ]
```

### [Критерий успеха]
- `java -version` показывает **17.x**.
- Плагины установлены, в списке `Installed plugins` они активны.
- В настройках Jenkins появились `JDK` и `Maven`.

> ⚠️ **Важно: Java и Gradle 8.4**
> Gradle 8.4 стабильно работает с **JDK 17**. Свежие JDK 23/24 часто дают:
> `Unsupported class file major version ...` или `Could not determine java version`.
> Это должно быть исправлено **и локально, и на агенте Jenkins**: `JAVA_HOME` должен указывать на JDK 17. Не обновляй wrapper «наугад» — сначала попробуй JDK 17.

---

# МОДУЛЬ 1: Gradle, JUnit, Git Revert и JaCoCo

## Шаг 1. Репозиторий и `.gitignore`

### [Терминал / Код]

<details open>
<summary>🍏 Вкладка 1 — macOS</summary>

```bash
git clone <REPO1_URL> <login>-lab1
cd <login>-lab1
git branch -a
chmod +x gradlew
stat -f "%Sp %N" gradlew
```

</details>

<details>
<summary>🐧 Вкладка 2 — Alt Linux</summary>

```bash
git clone <REPO1_URL> <login>-lab1
cd <login>-lab1
git branch -a
chmod +x gradlew
stat -c "%A %n" gradlew
```

</details>

Создай/исправь `.gitignore`:

```gitignore
# macOS
.DS_Store

# Резервные копии файлов: суффикс ~ и префикс ~
*~
~*

# Кэш Gradle и результаты сборки
.gradle/
build/

# НЕ добавлять сюда:
# gradle/        ← это каталог Gradle Wrapper, его нельзя игнорировать!
# gradlew
# gradlew.bat
# *.jar          ← иначе можно случайно исключить gradle-wrapper.jar
```

```text
Структура репозитория:

<repo1>/
├── gradlew                         ← ДОЛЖЕН быть в Git
├── gradlew.bat                     ← ДОЛЖЕН быть в Git
├── gradle/
│   └── wrapper/
│       ├── gradle-wrapper.jar      ← ДОЛЖЕН быть в Git (бинарник!)
│       └── gradle-wrapper.properties
├── .gitignore
├── .gradle/                        ← игнорируется
└── build/                          ← игнорируется
```

Зафиксируй изменения и проверь, что Wrapper не заблокирован:

```bash
git add .gitignore
git commit -m "Lab1: configure .gitignore"
git push origin HEAD

git ls-files gradlew gradlew.bat gradle/wrapper/gradle-wrapper.jar gradle/wrapper/gradle-wrapper.properties
git check-ignore -v .gradle build .DS_Store "file~" "~file" || true
```

Если wrapper-файлы отсутствуют в Git:

```bash
chmod +x gradlew
git update-index --chmod=+x gradlew
git add -f gradlew gradlew.bat gradle/wrapper/gradle-wrapper.jar gradle/wrapper/gradle-wrapper.properties
git commit -m "Lab1: track Gradle wrapper"
git push origin HEAD
```

### [Интерфейс Jenkins]
На этом шаге Jenkins не требуется — проверка идёт в Git и терминале. Jenkins прочитает репозиторий в шаге 2.

### [Критерий успеха]
- `git status` — рабочее дерево чистое.
- `git ls-files ...` выводит **4 файла Wrapper**.
- `git check-ignore` показывает совпадения для `.gradle`, `build`, `.DS_Store`, `file~`, `~file`, но **не для wrapper-файлов**.

> ⚠️ **Важно: `.gradle/` ≠ `gradle/`**
> `.gradle/` с точкой — это локальный кэш, его можно игнорировать. `gradle/` без точки содержит Wrapper и должен быть в репозитории. Также нельзя игнорировать `*.jar` без исключения `!gradle/wrapper/gradle-wrapper.jar`, иначе Jenkins не сможет запустить сборку.

> 📝 **В отчёт:** итоговый `.gitignore` и вывод `git ls-files`, подтверждающий, что `gradlew`, `gradlew.bat` и `gradle/wrapper/*` отслеживаются Git.

---

## Шаг 2. Первичная сборка: Freestyle project + Gradle Wrapper

### [Терминал / Код]

<details open>
<summary>🍏 Вкладка 1 — macOS</summary>

```bash
cd <login>-lab1
export JAVA_HOME=$(/usr/libexec/java_home -v 17)
export PATH="$JAVA_HOME/bin:$PATH"
./gradlew --version
./gradlew clean build
git branch -a
```

</details>

<details>
<summary>🐧 Вкладка 2 — Alt Linux</summary>

```bash
cd <login>-lab1
export JAVA_HOME=$(dirname "$(dirname "$(readlink -f "$(command -v javac)")")")
export PATH="$JAVA_HOME/bin:$PATH"
./gradlew --version
./gradlew clean build
git branch -a
```

</details>

Проверь ветку: если в репозитории `main`, в Jenkins указываем `*/main`; если `master` — `*/master`.

```bash
git remote show origin | sed -n 's/.*HEAD branch: //p'
grep distributionUrl gradle/wrapper/gradle-wrapper.properties
```

### [Интерфейс Jenkins]

```text
Dashboard → New Item

┌──────────────────────────────────────────────────────────┐
│ Item name: [ ivanov-lab1-gradle ]                        │
│                                                          │
│ (•) Freestyle project                                    │
│ ( ) Pipeline                                             │
│ ( ) Multi-configuration project                          │
│                                                          │
│ [ OK ]                                                   │
└──────────────────────────────────────────────────────────┘
```

Имя проекта — **с префиксом логина**, например `ivanov-lab1-gradle`.

На странице `Configure`:

```text
┌─ General ────────────────────────────────────────────────┐
│ Description: [ Lab 1: Gradle, JUnit, git revert, JaCoCo ]│
└──────────────────────────────────────────────────────────┘

┌─ Source Code Management ─────────────────────────────────┐
│ (•) Git                                                  │
│                                                          │
│ Repository URL: [ https://github.com/<login>/<repo>.git ]│
│ Credentials:    [ - none - ▾ ]                           │
│                  (для приватного репо — выбрать PAT)     │
│                                                          │
│ Branches to build                                        │
│ Branch Specifier (blank for 'any'): [ */main ]           │
└──────────────────────────────────────────────────────────┘

┌─ Build Steps ────────────────────────────────────────────┐
│ Add build step ▾ → Invoke Gradle script                  │
│                                                          │
│ Gradle Version:                 [ (Default) ▾ ]          │
│ [x] Use Gradle Wrapper                                   │
│ [x] Make gradlew executable                              │
│ Tasks:                          [ clean build ]          │
│ [ Advanced... ]                                          │
└──────────────────────────────────────────────────────────┘

[ Save ]
```

После сохранения: слева `Build Now`.

Ожидаемый результат в `Console Output`:

```text
> Task :compileJava
> Task :test
> Task :build
BUILD SUCCESSFUL
Finished: SUCCESS
```

### [Критерий успеха]
- Сборка **#1** зелёная, `Finished: SUCCESS`.
- В `Console Output` есть `BUILD SUCCESSFUL`.
- В рабочем пространстве появились `build/test-results/test/TEST-*.xml`.
- Jenkins скачал Gradle через Wrapper, а не использовал случайно установленную версию.

> ⚠️ **Важно: ветки `main` и `master`**
> В старых версиях Jenkins по умолчанию стоит `*/master`. Если репозиторий на GitHub использует `main`, сборка упадёт с сообщением вроде `Couldn't find any revision to build. Verify the repository and branch configuration for this job.` Проверь ветку командой `git branch -a` / `git remote show origin` и укажи `*/main` или `*/master` соответственно.

> ⚠️ **Важно: Java на агенте Jenkins**
> Локально `./gradlew --version` может работать, а Jenkins — падать, если служба Jenkins запущена на другой Java. Ошибки вида `Unsupported class file major version` или `Could not determine java version` означают, что Gradle 8.4 запущен на слишком новой Java. Укажи JDK 17 в окружении агента Jenkins.

> ⚠️ **Важно: `Make gradlew executable`**
> На macOS/Alt Linux без права выполнения будет `./gradlew: Permission denied`. Галочка `Make gradlew executable` в Jenkins и `chmod +x gradlew` локально решают проблему.

> 📝 **В отчёт:** имя job, URL job, ветка (`main`/`master`), номер успешной сборки #1, фрагмент `Console Output` с `BUILD SUCCESSFUL`.

---

## Шаг 3. Публикация тестов JUnit

### [Терминал / Код]
Терминальные команды не нужны — настройка выполняется в Jenkins.

### [Интерфейс Jenkins]

```text
Configure → Post-build Actions

┌─ Add post-build action ▾ → Publish JUnit test result report ─┐
│                                                              │
│ Test report XMLs: [ build/test-results/test/*.xml ]          │
│                                                              │
│ [ ] Allow empty results                                      │
│ [ ] Retain long standard output/error                        │
│ [ Advanced... ]                                              │
└──────────────────────────────────────────────────────────────┘

[ Save ] → Build Now
```

Сборка **#2**.

Проверь:
- На странице сборки появилась ссылка `Test Result`.
- В `Console Output` есть `Recording test results` и нет ошибок парсинга XML.
- В отчёте видны количество тестов, `0 failures`, `0 skipped`.

### [Критерий успеха]
- Сборка зелёная.
- `Test Result` открывается, отображает список тестов и тренд.
- Количество тестов совпадает с количеством тестов в проекте.

> ⚠️ **Важно: почему `build/test-results/test/*.xml`, а не `**/*.xml`**
> Gradle пишет JUnit XML именно в `build/test-results/test/TEST-*.xml`. Широкий шаблон `**/*.xml` (а тем более `**/*`) захватывает посторонние XML и служебные файлы Gradle: отчёт JaCoCo `jacocoTestReport.xml`, файлы IDE, внутренние файлы сборки. JUnit-парсер пытается читать их как тестовые отчёты и падает — типичный симптом: ошибка чтения `checksums.lock` или `not a valid XML` в `Console Output`, искажённая статистика или FAILURE сборки. Поэтому путь должен быть точным и относительным от корня workspace.

> ⚠️ **Важно: `Allow empty results`**
> Не включай эту галочку «чтобы сборка стала зелёной». Если XML не найдены, CI должен падать: значит, тесты не запустились или путь неверный. Для гарантированного запуска тестов используй `clean build` или `clean test`, а не просто `build` на прогретом workspace.

> 📝 **В отчёт:** номер сборки #2, скриншот вкладки `Test Result`, URL вида `<JENKINS_URL>/job/<login>-lab1-gradle/2/testReport/`, количество тестов и время выполнения.

---

## Шаг 4. Внесение логической ошибки, падение сборки и `git revert`

### [Терминал / Код]

Сначала найди метод, который уже покрыт тестом:

<details open>
<summary>🍏 Вкладка 1 — macOS</summary>

```bash
cd <login>-lab1
git pull --ff-only
find src/main/java -name '*.java'
```

</details>

<details>
<summary>🐧 Вкладка 2 — Alt Linux</summary>

```bash
cd <login>-lab1
git pull --ff-only
find src/main/java -name '*.java'
```

</details>

Внеси **логическую** ошибку в `src/main/java/...`, не ломая компиляцию. Пример:

```java
// Пример: src/main/java/.../Calculator.java
public int add(int a, int b) {
    return a - b;   // было: return a + b;
}
```

Главное правило: типы, сигнатуры и импорты остаются корректными — компилятор не должен ругаться, но существующий тест должен упасть.

```bash
git diff
git add src/main/java/...
git commit -m "Lab1: introduce logic error to verify CI failure"
git push origin HEAD
```

В Jenkins: `Build Now` → сборка **#3**.

Ожидаемый результат:

```text
> Task :compileJava
> Task :test FAILED
1 test failed
BUILD FAILED
Finished: FAILURE
```

Открой `Test Result` у сборки #3 и зафиксируй упавший тест и stacktrace.

Теперь откати изменения **новым коммитом**:

```bash
git status
git revert --no-edit HEAD
git log --oneline -4
git push origin HEAD
```

Если запустить `git revert HEAD` без `--no-edit`, откроется редактор для сообщения коммита: сохрани и закрой его (`Esc`, затем `:wq` в vim).

В Jenkins: `Build Now` → сборка **#4**.

```text
Build History
#4  SUCCESS  ← после git revert
#3  FAILURE  ← логическая ошибка (ожидаемо)
#2  SUCCESS  ← публикация JUnit
#1  SUCCESS  ← первая сборка
```

### [Интерфейс Jenkins]
Дополнительных настроек нет. Используй уже созданный job `ivanov-lab1-gradle`.

### [Критерий успеха]
- Сборка **#3** — `FAILURE` именно на этапе `:test`, компиляция прошла.
- В `Test Result` #3 виден упавший тест.
- В `git log --oneline -4` есть исходный «плохой» коммит и коммит вида `Revert "Lab1: introduce logic error..."`.
- Сборка **#4** — `SUCCESS`, тесты снова проходят.

```text
Правильная история Git после отката:

A ── B ── C(логическая ошибка) ── D(Revert "C")
                              ↑
                    история не переписана,
                    удалённый репозиторий безопасен
```

> ⚠️ **Важно: `git revert` vs `git reset`**
> Ошибочный коммит уже отправлен в удалённый репозиторий. `git revert HEAD` создаёт новый коммит, который отменяет изменения, и сохраняет историю — это безопасно для всех, кто уже сделал `git pull`. `git reset --hard HEAD~1` переписывает историю и требует `git push --force`, что недопустимо для общей ветки.

> 📝 **В отчёт:** номер #3 с `FAILURE`, название упавшего теста, номер #4 с `SUCCESS`, вывод `git log --oneline -4`, подтверждающий наличие revert-коммита.

---

## Шаг 5. Покрытие кода JaCoCo

### [Терминал / Код]

Добавь в `build.gradle` плагин JaCoCo и связку `finalizedBy jacocoTestReport`:

```groovy
plugins {
    id 'java'
    id 'jacoco'
}

jacoco {
    toolVersion = '0.8.11'
}

test {
    useJUnitPlatform()          // только если проект использует JUnit 5!
    finalizedBy jacocoTestReport
}

jacocoTestReport {
    dependsOn test
    reports {
        xml.required = true
        html.required = true
        csv.required = false
    }
}
```

Если в проекте **JUnit 4**, строку `useJUnitPlatform()` не добавляй. Если блок `plugins { ... }` уже есть — просто добавь `id 'jacoco'`, не дублируя `id 'java'`.

Проверь локально:

<details open>
<summary>🍏 Вкладка 1 — macOS</summary>

```bash
cd <login>-lab1
export JAVA_HOME=$(/usr/libexec/java_home -v 17)
export PATH="$JAVA_HOME/bin:$PATH"
./gradlew clean test jacocoTestReport
ls -lh build/jacoco/test.exec
ls -lh build/reports/jacoco/test/jacocoTestReport.xml
```

</details>

<details>
<summary>🐧 Вкладка 2 — Alt Linux</summary>

```bash
cd <login>-lab1
export JAVA_HOME=$(dirname "$(dirname "$(readlink -f "$(command -v javac)")")")
export PATH="$JAVA_HOME/bin:$PATH"
./gradlew clean test jacocoTestReport
ls -lh build/jacoco/test.exec
ls -lh build/reports/jacoco/test/jacocoTestReport.xml
```

</details>

Зафиксируй изменения:

```bash
git add build.gradle
git commit -m "Lab1: add JaCoCo coverage report generation"
git push origin HEAD
```

### [Интерфейс Jenkins]

```text
Configure → Post-build Actions

┌─ Add post-build action ▾ → Record JaCoCo coverage report ──────┐
│                                                                │
│ Path to exec files:         [ build/jacoco/test.exec ]         │
│ Path to class directories:  [ build/classes/java/main ]        │
│ Path to source directories: [ src/main/java ]                  │
│ Inclusion rules:            [ **/*.class ]                     │
│ Exclusion rules:            [ **/*Test* ]                      │
│                                                                │
│ [ ] Change build status according to thresholds?               │
│     (не включать для лабораторной)                             │
└────────────────────────────────────────────────────────────────┘

[ Save ] → Build Now
```

Сборка **#5**.

После сборки:
1. Открой страницу сборки/проекта.
2. Слева выбери `JaCoCo Coverage Report` (в некоторых версиях — `Coverage Report`).
3. Найди класс с непокрытым методом: красные строки/методы — не покрыты, жёлтые — частично покрыты.

### [Критерий успеха]
- Сборка #5 зелёная.
- В `Console Output` нет ошибок `No JaCoCo exec file` / `JaCoCo report not found`.
- Отчёт JaCoCo открывается по ссылке, показывает проценты покрытия по классам и исходникам.
- Ты нашёл конкретный непокрытый метод и записал текущий процент покрытия.

> ⚠️ **Важно: зачем исключать тесты `**/*Test*`**
> Покрытие должно измерять **производственный код** в `src/main/java`, а не тестовые классы. Если тесты попадут в отчёт, они искусственно завысят процент и «спрячут» непокрытую бизнес-логику. Поэтому в `Exclusion rules` указываем `**/*Test*`, а `Path to class directories` ведёт на `build/classes/java/main`, а не на `test`.

> ⚠️ **Важно: отчёт пустой или 0%**
> Проверь три вещи: существует ли `build/jacoco/test.exec`; совпадает ли `Path to exec files`; не указывает ли `Path to class directories` на несуществующую папку. Также помогает `clean test` вместо `test`, чтобы задача не была `UP-TO-DATE`.

---

### Добавление юнит-теста на непокрытый метод

#### [Терминал / Код]

Открой в отчёте JaCoCo непокрытый метод, например `Calculator.divide(...)`, и добавь тест в `src/test/java/...`.

Пример для JUnit 5:

```java
package org.example;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;

class CalculatorTest {

    @Test
    void shouldDivideNumbers() {
        Calculator calculator = new Calculator();
        assertEquals(2, calculator.divide(6, 3));
    }
}
```

Для JUnit 4 импорты будут такими:

```java
import org.junit.Test;
import static org.junit.Assert.assertEquals;
```

Название класса и пакет подставь по существующим тестам проекта. Обязательно используй `assert...`, иначе метод может остаться частично покрытым.

<details open>
<summary>🍏 Вкладка 1 — macOS</summary>

```bash
cd <login>-lab1
export JAVA_HOME=$(/usr/libexec/java_home -v 17)
./gradlew clean test jacocoTestReport
git add src/test/java/...
git commit -m "Lab1: add test for uncovered method"
git push origin HEAD
```

</details>

<details>
<summary>🐧 Вкладка 2 — Alt Linux</summary>

```bash
cd <login>-lab1
export JAVA_HOME=$(dirname "$(dirname "$(readlink -f "$(command -v javac)")")")
./gradlew clean test jacocoTestReport
git add src/test/java/...
git commit -m "Lab1: add test for uncovered method"
git push origin HEAD
```

</details>

#### [Интерфейс Jenkins]
Снова `Build Now` в job `ivanov-lab1-gradle` → сборка **#6**.

#### [Критерий успеха]
- Сборка #6 зелёная.
- В `Test Result` количество тестов увеличилось на 1.
- В `JaCoCo Coverage Report` добавленный метод стал зелёным, общий процент покрытия вырос по сравнению с #5.

> 📝 **В отчёт:** номера сборок #5 и #6, скриншоты отчёта JaCoCo «до» и «после», название класса/метода, который был непокрыт, название нового теста, процент покрытия до/после.

---

## Чек-лист артефактов Модуля 1

- [ ] URL job: `<JENKINS_URL>/job/<login>-lab1-gradle/`
- [ ] Сборка **#1** — первая успешная сборка, фрагмент `Console Output`.
- [ ] Сборка **#2** — успешная публикация JUnit, ссылка `Test Result`.
- [ ] Сборка **#3** — ожидаемый `FAILURE`, имя упавшего теста и stacktrace.
- [ ] Сборка **#4** — успешная после `git revert`.
- [ ] Вывод `git log --oneline -4` с revert-коммитом.
- [ ] Сборка **#5** — отчёт JaCoCo до добавления теста, процент покрытия.
- [ ] Сборка **#6** — отчёт JaCoCo после добавления теста, процент покрытия.
- [ ] `.gitignore` и вывод `git ls-files`, подтверждающий, что Gradle Wrapper в Git.
- [ ] Ссылка на JUnit-отчёт: `<JENKINS_URL>/job/<login>-lab1-gradle/2/testReport/`
- [ ] Ссылки/скриншоты JaCoCo-отчёта для #5 и #6.

---

# МОДУЛЬ 2: Сборка `.exe` (Launch4j) и публикация Javadoc (Maven)

## Шаг 1. Форк репозитория и разблокировка Gradle Wrapper

### [Терминал / Код]

На GitHub открой репозиторий для `.exe` и нажми:

```text
Fork → Create fork
```

Затем клонируй **свой форк**:

<details open>
<summary>🍏 Вкладка 1 — macOS</summary>

```bash
git clone https://github.com/<login>/<fork-exe-repo>.git
cd <fork-exe-repo>
git branch --show-current
ls -l gradlew
git check-ignore -v gradlew gradlew.bat gradle/wrapper/gradle-wrapper.jar gradle/wrapper/gradle-wrapper.properties || true
git ls-files | grep -E '^(gradlew|gradlew\.bat|gradle/wrapper/)' || true
```

</details>

<details>
<summary>🐧 Вкладка 2 — Alt Linux</summary>

```bash
git clone https://github.com/<login>/<fork-exe-repo>.git
cd <fork-exe-repo>
git branch --show-current
ls -l gradlew
git check-ignore -v gradlew gradlew.bat gradle/wrapper/gradle-wrapper.jar gradle/wrapper/gradle-wrapper.properties || true
git ls-files | grep -E '^(gradlew|gradlew\.bat|gradle/wrapper/)' || true
```

</details>

В `.gitignore` найди и удали/закомментируй строки, которые блокируют Wrapper:

```gitignore
# Удалить или закомментировать:
# gradlew
# gradlew.bat
# gradle/
# gradle/wrapper/
# *.jar
```

Если в проекте есть глобальное `*.jar`, добавь исключение **после** него:

```gitignore
*.jar
!gradle/wrapper/gradle-wrapper.jar
```

Если игнорируется весь каталог `gradle/`, недостаточно добавить только `!gradle/wrapper/gradle-wrapper.jar` — нужно убрать игнорирование родительских каталогов `gradle/` и `gradle/wrapper/`.

Добавь Wrapper в Git и запушь:

```bash
chmod +x gradlew
git add .gitignore gradlew gradlew.bat gradle/wrapper
git add -f gradle/wrapper/gradle-wrapper.jar
git commit -m "Lab2: unignore and track Gradle wrapper"
git push origin HEAD

git ls-files gradlew gradlew.bat gradle/wrapper/gradle-wrapper.jar gradle/wrapper/gradle-wrapper.properties
```

### [Интерфейс Jenkins]
На этом шаге Jenkins не требуется — файлы готовятся в форке на GitHub.

### [Критерий успеха]
- В форке отслеживаются все 4 файла:
  - `gradlew`
  - `gradlew.bat`
  - `gradle/wrapper/gradle-wrapper.jar`
  - `gradle/wrapper/gradle-wrapper.properties`
- `git check-ignore` не выводит эти файлы.
- `.gitignore` не блокирует `gradlew`, `gradlew.bat` и `gradle/wrapper/*`.

> ⚠️ **Важно: `gradle-wrapper.jar` — обязательный бинарник**
> Без него Jenkins упадёт с ошибкой `Could not find or load main class org.gradle.wrapper.GradleWrapperMain`. Не игнорируй `*.jar` без исключения для `gradle-wrapper.jar`. Файл `gradlew.bat` нужен для полноты Wrapper, даже если ты работаешь на macOS или Alt Linux и сам его не запускаешь.

> 📝 **В отчёт:** URL форка, фрагмент `.gitignore` после исправления, вывод `git ls-files` с четырьмя файлами Wrapper.

---

## Шаг 2. Обновление `build.gradle` под Gradle 8 и подключение Launch4j

### [Терминал / Код]

<details open>
<summary>🍏 Вкладка 1 — macOS</summary>

```bash
cd <fork-exe-repo>
export JAVA_HOME=$(/usr/libexec/java_home -v 17)
export PATH="$JAVA_HOME/bin:$PATH"
grep -R "static void main" -n src/main/java
cat build.gradle
cat gradle/wrapper/gradle-wrapper.properties
```

</details>

<details>
<summary>🐧 Вкладка 2 — Alt Linux</summary>

```bash
cd <fork-exe-repo>
export JAVA_HOME=$(dirname "$(dirname "$(readlink -f "$(command -v javac)")")")
export PATH="$JAVA_HOME/bin:$PATH"
grep -R "static void main" -n src/main/java
cat build.gradle
cat gradle/wrapper/gradle-wrapper.properties
```

</details>

Найди главный класс — он понадобится для `mainClassName`.

Типичные замены старого синтаксиса Gradle:

```text
Старый синтаксис                  → Gradle 8

apply plugin: 'java'              → plugins { id 'java' ... }
compile 'group:artifact:version'  → implementation 'group:artifact:version'
testCompile '...'                 → testImplementation '...'
runtime '...'                     → runtimeOnly '...'
testRuntime '...'                 → testRuntimeOnly '...'
jcenter()                         → mavenCentral()
mainClassName = '...' (корневой)  → application { mainClass = '...' }
```

Шаблон нового `build.gradle`:

```groovy
plugins {
    id 'java'
    // id 'application'   // оставить, если проект реально использует application plugin
    id 'edu.sc.seis.launch4j' version '3.0.6'
}

repositories {
    mavenCentral()
}

dependencies {
    implementation '...'        // бывшие compile-зависимости
    testImplementation '...'    // бывшие testCompile-зависимости
}

launch4j {
    mainClassName = '<main-class>'   // FQCN, например org.example.Main
}
```

Для лабораторной в блоке `launch4j` достаточно только `mainClassName`; остальные параметры плагин берёт по умолчанию.

Если проект использует `application` plugin, его настройка в Gradle 8:

```groovy
application {
    mainClass = '<main-class>'
}
```

Проверь версию Gradle в Wrapper:

```bash
grep distributionUrl gradle/wrapper/gradle-wrapper.properties
```

Должно быть:

```properties
distributionUrl=https\://services.gradle.org/distributions/gradle-8.4-bin.zip
```

Если там старая версия и Wrapper ещё запускается:

```bash
./gradlew wrapper --gradle-version 8.4
```

Проверь локальную сборку:

<details open>
<summary>🍏 Вкладка 1 — macOS</summary>

```bash
export JAVA_HOME=$(/usr/libexec/java_home -v 17)
./gradlew clean build createExe
ls -lh build/launch4j/
file build/launch4j/*.exe
```

</details>

<details>
<summary>🐧 Вкладка 2 — Alt Linux</summary>

```bash
export JAVA_HOME=$(dirname "$(dirname "$(readlink -f "$(command -v javac)")")")
export PATH="$JAVA_HOME/bin:$PATH"
./gradlew clean build createExe
ls -lh build/launch4j/
file build/launch4j/*.exe
```

</details>

Зафиксируй изменения:

```bash
git status
git add .gitignore build.gradle gradle/wrapper/gradle-wrapper.properties
git commit -m "Lab2: update to Gradle 8 and add Launch4j"
git push origin HEAD
```

### [Интерфейс Jenkins]
На этом шаге Jenkins ещё не используется; job создаётся в следующем шаге.

### [Критерий успеха]
- `./gradlew clean build createExe` завершается `BUILD SUCCESSFUL`.
- В `build/launch4j/` появился файл `*.exe`.
- `file build/launch4j/*.exe` показывает PE32/PE32+ executable для MS Windows, например:
  `PE32 executable (GUI) Intel 80386, for MS Windows`.
- Нет ошибок вида `Could not find method compile()` или `Main class ... not found`.

> ⚠️ **Важно: старая Java и Gradle 8.4**
> Если локальная Java — 23/24, Wrapper может упасть до выполнения задач: `Unsupported class file major version` / `Could not determine java version`. Переключись на JDK 17. Если в проекте старый Wrapper, обнови его до Gradle 8.4, но не запускай Gradle 8.4 на слишком новой Java.

> ⚠️ **Важно: `mainClassName`**
> Указывай полное имя класса с пакетом: `org.example.Main`, а не просто `Main`. Если указать неверно, `createExe` или запуск `.exe` не найдут главный класс. Имя можно проверить командой `grep -R "static void main" -n src/main/java`.

> 📝 **В отчёт:** итоговый `build.gradle`, значение `mainClassName`, вывод `./gradlew clean build createExe`, вывод `ls -lh build/launch4j/` и `file build/launch4j/*.exe`.

---

## Шаг 3. Jenkins job для сборки `.exe` и архивирования артефакта

### [Терминал / Код]
Команды не нужны — настройка в Jenkins. Убедись, что изменения из шагов 1–2 уже в `git push`.

### [Интерфейс Jenkins]

```text
Dashboard → New Item

┌──────────────────────────────────────────────────────────┐
│ Item name: [ ivanov-lab2-exe ]                           │
│                                                          │
│ (•) Freestyle project                                    │
│                                                          │
│ [ OK ]                                                   │
└──────────────────────────────────────────────────────────┘
```

На `Configure`:

```text
┌─ Source Code Management ─────────────────────────────────┐
│ (•) Git                                                  │
│                                                          │
│ Repository URL: [ https://github.com/<login>/<fork-exe-repo>.git ]│
│ Credentials:    [ - none - ▾ ]                           │
│                                                          │
│ Branch Specifier (blank for 'any'): [ */main ]           │
└──────────────────────────────────────────────────────────┘

┌─ Build Steps ────────────────────────────────────────────┐
│ Add build step ▾ → Invoke Gradle script                  │
│                                                          │
│ Gradle Version:          [ (Default) ▾ ]                 │
│ [x] Use Gradle Wrapper                                   │
│ [x] Make gradlew executable                              │
│ Tasks:                   [ clean build createExe ]       │
│ [ Advanced... ]                                          │
└──────────────────────────────────────────────────────────┘

┌─ Post-build Actions ─────────────────────────────────────┐
│ Add post-build action ▾ → Archive the artifacts          │
│                                                          │
│ Files to archive: [ build/launch4j/*.exe ]               │
│ [x] Archive only if build is successful                  │
│ [ ] Allow empty archive                                  │
│ [ Advanced... ]                                          │
└──────────────────────────────────────────────────────────┘

[ Save ] → Build Now
```

Сборка **#1**.

Ожидаемый фрагмент `Console Output`:

```text
> Task :createExe
> Task :build
BUILD SUCCESSFUL
Archiving artifacts
Finished: SUCCESS
```

На странице сборки появится блок `Build Artifacts` со ссылкой на `.exe`:

```text
<JENKINS_URL>/job/<login>-lab2-exe/1/artifact/build/launch4j/<имя>.exe
```

### [Критерий успеха]
- Сборка зелёная.
- В `Build Artifacts` есть `.exe`, файл скачивается и имеет ненулевой размер.
- В `Console Output` есть `Archiving artifacts`.
- `file` у скачанного `.exe` показывает Windows PE-файл.

> ⚠️ **Важно: артефакт не появился**
> Проверь: в `Tasks` есть `createExe`; путь в `Files to archive` — именно `build/launch4j/*.exe`; сборка дошла до `Archiving artifacts`. Если был FAILURE до архивации, артефакт не сохранится, потому что включено `Archive only if build is successful`. Не включай `Allow empty archive` — пустой архив должен считаться ошибкой.

> 📝 **В отчёт:** номер сборки #1, скриншот `Build Artifacts`, прямую ссылку на `.exe`, размер файла и вывод `file` (если делал локально).

---

## Шаг 4. Публикация документации Maven на главную страницу проекта

### [Терминал / Код]

Сделай форк второго репозитория на GitHub:

```text
Репозиторий Maven → Fork → Create fork
```

Клонируй форк:

<details open>
<summary>🍏 Вкладка 1 — macOS</summary>

```bash
git clone https://github.com/<login>/<fork-maven-repo>.git
cd <fork-maven-repo>
git branch --show-current
grep -n "maven-javadoc-plugin\|outputDirectory\|maven.test.skip" pom.xml || true
```

</details>

<details>
<summary>🐧 Вкладка 2 — Alt Linux</summary>

```bash
git clone https://github.com/<login>/<fork-maven-repo>.git
cd <fork-maven-repo>
git branch --show-current
grep -n "maven-javadoc-plugin\|outputDirectory\|maven.test.skip" pom.xml || true
```

</details>

Проверь, куда проект генерирует Javadoc. Нужен каталог `target/apidocs`. Если в `pom.xml` это уже настроено — пропусти правку. Если нет — добавь в `<build><plugins>...</plugins></build>`:

```xml
<plugin>
    <groupId>org.apache.maven.plugins</groupId>
    <artifactId>maven-javadoc-plugin</artifactId>
    <version>3.6.3</version>
    <configuration>
        <outputDirectory>${project.build.directory}/apidocs</outputDirectory>
        <!-- при ошибках doclint на старом коде: -->
        <doclint>none</doclint>
    </configuration>
</plugin>
```

Проверь локально (в CLI `-D` нужен, в Jenkins `Properties` — нет):

<details open>
<summary>🍏 Вкладка 1 — macOS</summary>

```bash
export JAVA_HOME=$(/usr/libexec/java_home -v 17)
export PATH="$JAVA_HOME/bin:$PATH"
# если mvn не установлен: brew install maven
mvn -q clean package javadoc:javadoc -Dmaven.test.skip=true
ls -la target/apidocs/index.html
```

</details>

<details>
<summary>🐧 Вкладка 2 — Alt Linux</summary>

```bash
# если mvn не установлен: sudo apt-get install -y maven
export JAVA_HOME=$(dirname "$(dirname "$(readlink -f "$(command -v javac)")")")
export PATH="$JAVA_HOME/bin:$PATH"
mvn -q clean package javadoc:javadoc -Dmaven.test.skip=true
ls -la target/apidocs/index.html
```

</details>

Если менял `pom.xml`:

```bash
git add pom.xml
git commit -m "Lab2: configure Javadoc output to target/apidocs"
git push origin HEAD
```

### [Интерфейс Jenkins]

```text
Dashboard → New Item

┌──────────────────────────────────────────────────────────┐
│ Item name: [ ivanov-lab2-javadoc ]                       │
│                                                          │
│ (•) Freestyle project                                    │
│                                                          │
│ [ OK ]                                                   │
└──────────────────────────────────────────────────────────┘
```

На `Configure`:

```text
┌─ Source Code Management ─────────────────────────────────┐
│ (•) Git                                                  │
│                                                          │
│ Repository URL: [ https://github.com/<login>/<fork-maven-repo>.git ]│
│ Credentials:    [ - none - ▾ ]                           │
│                                                          │
│ Branch Specifier (blank for 'any'): [ */main ]           │
└──────────────────────────────────────────────────────────┘

┌─ Build Steps ────────────────────────────────────────────┐
│ Add build step ▾ → Invoke top-level Maven targets        │
│                                                          │
│ Maven Version: [ (Default) ▾ ]   (или maven3)            │
│ Goals:         [ clean package javadoc:javadoc ]         │
│                                                          │
│ [ Advanced... ]                                          │
│ ┌─ Properties ───────────────────────────────────────────┐│
│ │ maven.test.skip=true                                   ││
│ │                                                        ││
│ │ БЕЗ -D! Jenkins сам добавит -D к каждой строке.        ││
│ └────────────────────────────────────────────────────────┘│
└──────────────────────────────────────────────────────────┘

┌─ Post-build Actions ─────────────────────────────────────┐
│ Add post-build action ▾ → Publish Javadoc                │
│                                                          │
│ Directory: [ target/apidocs ]                            │
│ [ ] Retain Javadoc for each successful build             │
│ [ Advanced... ]                                          │
└──────────────────────────────────────────────────────────┘

[ Save ] → Build Now
```

Сборка **#1**.

Ожидаемый результат:
- `Finished: SUCCESS`;
- в `Console Output` Maven завершился `BUILD SUCCESS`, тесты не запускались;
- на главной странице job появилась ссылка `Javadoc`;
- ссылка ведёт на `<JENKINS_URL>/job/<login>-lab2-javadoc/javadoc/`, открывается `index.html` с документацией.

### [Критерий успеха]
- Сборка зелёная.
- В `Workspace` существует `target/apidocs/index.html`.
- На главной странице проекта есть пункт `Javadoc`, открывающий сгенерированную документацию.
- В логе Maven нет запуска тестов (Surefire не выполнялся), потому что установлен `maven.test.skip=true`.

> ⚠️ **Важно: почему `maven.test.skip=true` пишется без `-D`**
> Поле `Properties` в Jenkins — это не командная строка. Jenkins сам преобразует каждую строку `key=value` в аргумент `-Dkey=value` для Maven. Если написать `-Dmaven.test.skip=true`, Maven получит некорректное свойство вида `-D-Dmaven.test.skip=true`, и тесты не будут пропущены. В терминале, наоборот, пишешь `-Dmaven.test.skip=true`, потому что там ты сам формируешь аргумент.

> ⚠️ **Важно: `maven.test.skip` vs `skipTests`**
> `maven.test.skip=true` пропускает **и компиляцию, и запуск** тестов. `skipTests=true` только не запускает тесты, но всё равно компилирует тестовые классы. В лабораторной требуется именно `maven.test.skip=true`.

> ⚠️ **Важно: `Publish Javadoc` не находит документацию**
> Если сборка падает с сообщением, что Javadoc-директория не существует или пуста, проверь фактический путь: `find target -maxdepth 3 -type d -name apidocs`. Часто `mvn javadoc:javadoc` без настройки кладёт файлы в `target/site/apidocs`, а не в `target/apidocs`. Настрой `<outputDirectory>${project.build.directory}/apidocs</outputDirectory>` или укажи фактический путь в поле `Directory`. Если старые комментарии не проходят `doclint` на JDK 17 — добавь `<doclint>none</doclint>`. Если в задании указаны Goals `clean javadoc:javadoc`, можно использовать их; `maven.test.skip=true` оставь в `Properties` по требованию.

> 📝 **В отчёт:** URL job, номер сборки #1, Goals (`clean package javadoc:javadoc`), скриншот `Advanced → Properties` с `maven.test.skip=true`, скриншот главной страницы job со ссылкой `Javadoc`, URL страницы документации.

---

## Чек-лист артефактов Модуля 2

- [ ] URL форка для `.exe`.
- [ ] `.gitignore` и `git ls-files` — Wrapper разблокирован и отслеживается.
- [ ] `build.gradle` с `plugins`, `mavenCentral()`, `implementation`/`testImplementation` и `edu.sc.seis.launch4j` `3.0.6`.
- [ ] Значение `mainClassName`.
- [ ] Локальный вывод `./gradlew clean build createExe` и `file build/launch4j/*.exe`.
- [ ] URL job `<login>-lab2-exe`, номер сборки, ссылка на `Build Artifacts` / `.exe`.
- [ ] URL форка Maven-репозитория.
- [ ] URL job `<login>-lab2-javadoc`, номер сборки.
- [ ] Goals Maven и строка `maven.test.skip=true` в `Properties`.
- [ ] Ссылка `Javadoc` на главной странице job и URL сгенерированной документации.

---

# Мини-шпаргалка для защиты

**1. Чем `git revert` отличается от `git reset`?**
`git revert` создаёт новый коммит, отменяющий изменения, и сохраняет историю — безопасно для уже отправленной ветки. `git reset` перемещает указатель ветки и переписывает историю; для удалённого репозитория это требует `force push` и опасно для других разработчиков.

**2. Зачем нужен Gradle Wrapper?**
Wrapper фиксирует версию Gradle в `gradle/wrapper/gradle-wrapper.properties` и позволяет запускать `./gradlew` без ручной установки Gradle. Jenkins скачивает нужную версию сам, поэтому сборка воспроизводима на любом агенте.

**3. Как работают отчёты JUnit в Jenkins?**
Gradle пишет результаты тестов в XML-файлы `build/test-results/test/TEST-*.xml`. Jenkins JUnit-плагин читает их по указанному шаблону, строит отчёт, показывает упавшие тесты и тренд; при падении тестов сборка становится `FAILURE`, но отчёт всё равно публикуется.

**4. Зачем исключать тесты из JaCoCo?**
JaCoCo должен измерять покрытие производственного кода, а не тестовых классов. Если тесты попадут в отчёт, покрытие искусственно завышается; поэтому указывают `**/*Test*` и отдельный каталог классов `build/classes/java/main`.

**5. Как работает Launch4j?**
Launch4j не компилирует Java в машинный код, а создаёт Windows-лаунчер `.exe`, который запускает JVM и передаёт ей JAR приложения с указанным `mainClassName`. Файл `.exe` можно собрать на macOS/Linux, но запускать его нужно в Windows-совместимой среде.

**6. Что делает `maven.test.skip=true` и почему в Jenkins без `-D`?**
`maven.test.skip=true` полностью пропускает компиляцию и запуск тестов (в отличие от `skipTests=true`, который только не запускает тесты). В поле `Properties` Jenkins сам добавляет `-D` к каждой строке `key=value`, поэтому `-D` писать не нужно.

**7. Зачем `finalizedBy jacocoTestReport` и почему путь JUnit точный?**
`test { finalizedBy jacocoTestReport }` гарантирует запуск генерации JaCoCo-отчёта после задачи `test`, даже если тесты упали. Точный путь `build/test-results/test/*.xml` нужен, чтобы Jenkins читал только JUnit XML, а не посторонние XML и служебные файлы Gradle (`checksums.lock` и др.).
