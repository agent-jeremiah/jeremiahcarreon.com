# The portfolio page

This is proof A from direction 33: the portfolio page as one Laravel app. It reads my resume from `data/resume.json` at the root of the repo. That file stays the one source.

An AI coding agent writes most of the code. I set the direction and approve every change.

## What it needs

- PHP 8.5 and Composer 2.
- The Tailwind CLI on your path as `tailwindcss`. It is the standalone build from Tailwind's own releases. There is no `package.json` here.

## Run it

```
composer install
cp .env.example .env
php artisan key:generate
composer css
php artisan serve --host=127.0.0.1
```

## Test it

```
php artisan test
```

## Where things are

- `routes/web.php`: the one page.
- `app/Resume.php`: reads the resume file.
- `app/Inspector.php`: the four illustrated workflows. Every name and message in them is invented.
- `app/Systems.php`: the four production systems. A comment above each names the resume entries it rests on.
- `config/portfolio.php`: where the resume file is.
- `resources/views/`: the page and its sections.
- `resources/css/app.css`: the styles. `composer css` builds `public/css/app.css` from it.
- `public/fonts/` and `public/js/`: Inter, JetBrains Mono, and Alpine.js, served from here. Each folder's `README.txt` says where its files came from.
