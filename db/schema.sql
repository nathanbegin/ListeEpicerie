-- Schéma créé automatiquement au premier appel de l'API (api/_lib/db.js).
-- Ce fichier sert de référence ou pour une création manuelle dans la console SQL de Neon.

create table if not exists meals (
  id text primary key,
  title text not null,
  custom boolean not null default true,
  pos bigserial,
  created_by text,
  created_at timestamptz not null default now()
);

create table if not exists recipes (
  id text primary key,
  meal_id text references meals(id) on delete set null,
  title text not null,
  is_general boolean not null default false,
  custom boolean not null default true,
  excluded boolean not null default false,
  excludable boolean not null default false,
  exclude_label text,
  is_photo boolean not null default false,
  wide boolean not null default false,
  pos bigserial,
  created_by text,
  created_at timestamptz not null default now(),
  updated_by text,
  updated_at timestamptz not null default now()
);

create table if not exists items (
  id text primary key,
  recipe_id text not null references recipes(id) on delete cascade,
  name text not null,
  qty text not null default '',
  aisle text not null default 'Épicerie / garde-manger',
  store text not null default '',
  grp text not null default '',
  note text not null default '',
  merge_key text,
  photo_mark text,
  checked boolean not null default false,
  checked_by text,
  checked_at timestamptz,
  pos bigserial,
  created_by text,
  created_at timestamptz not null default now(),
  updated_by text,
  updated_at timestamptz not null default now()
);

create index if not exists items_recipe_idx on items(recipe_id);

create table if not exists events (
  id bigserial primary key,
  at timestamptz not null default now(),
  author text not null,
  type text not null,
  summary text not null
);

create table if not exists settings (
  key text primary key,
  value text,
  updated_by text,
  updated_at timestamptz not null default now()
);
