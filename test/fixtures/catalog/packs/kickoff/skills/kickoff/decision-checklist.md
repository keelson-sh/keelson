# Decision checklist

Kinds of choices, not products. Propose concrete options from what you look up
for this project. Take "Every project" and each section that fits the kind of
project; a dashboard inside a web app takes both.

## Every project

- **Language and framework:** what it is built with, and why that fits the
  scenarios and the people who will maintain it.
- **Official generator:** the stack's own tool that creates the project, and the
  options it is run with.
- **Package manager** for the stack.
- **Where it runs:** hosting or distribution, who owns the account, and the
  running cost the user accepts.
- **Data:** what is stored, where, who can see it, how it is backed up, and how
  long it is kept.
- **People and access:** whether there are accounts, how people sign in, and
  which roles can do what.
- **Money:** whether it takes payments, and through what kind of provider.
- **Messages:** email, notifications or texts it sends, and to whom.
- **Brand:** for anything people see, the brand from phase 3 (`docs.brand`):
  check that nothing in it is still open.
- **Languages:** the language of the product's interface (`language.ui`),
  whether there is more than one, and right-to-left scripts.
- **Accessibility:** the level it must meet.
- **Privacy and legal:** personal data it handles, the pages and consents that
  requires, and where users are.
- **Quality:** how it is tested, and whether checks run on every change.
- **Source control and CI:** where the repository is hosted and whether CI runs.
- **Who maintains it** after the first version, and how much time they have.

## Website

- **Content editing:** who changes the text and pictures after launch, and how:
  in the code, a content file or an editing screen.
- **Domain name** and who owns it.
- **Pages** in the first version, and how visitors find them: search engines,
  links, ads.
- **Forms:** what visitors send, and where it goes.
- **Visitor measurement:** whether to count visits, and the consent it needs.

## App or dashboard

- **Platforms:** browser, phone, desktop; installed or opened from a link.
- **Offline use:** what works without a connection.
- **Live updates:** whether screens update without a reload.
- **Data sources:** what it reads from other systems, how often, and what
  happens when a source is down.
- **Exports and reports:** files people take out of it.

## Game

- **Engine or framework** kind, and the platforms it ships on.
- **Input:** keyboard, touch, controller.
- **Core loop:** the one thing the player does again and again, and how long a
  session lasts.
- **Saving:** what is kept between sessions, and where.
- **Art and sound:** who makes them, in what style, and the placeholder plan.
- **Players:** single player, local or online multiplayer.

## Command-line tool or library

- **Who calls it:** people in a terminal, scripts, or other code.
- **Distribution:** how people install it, and on which operating systems.
- **Interface:** commands, options and output formats; for a library, the public
  API and how stable it is.
- **Configuration:** files, environment variables or flags.
- **Versioning and releases:** how versions are numbered and published.

## Service or API

- **Clients:** who calls it, and how they authenticate.
- **Interface style** and how it is versioned.
- **Limits:** expected load, rate limits and timeouts.
- **Background work:** scheduled or queued jobs.
- **Monitoring:** how failures are noticed, and by whom.
