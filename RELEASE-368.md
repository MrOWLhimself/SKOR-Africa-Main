# Release 368 · Instagram card rotation

Replaces v367 (v367 was not uploaded; upload this one instead).

## What changed
- `news-card.php` now draws four SKOR-branded 1080×1350 Instagram cards, picked with `&t=`:
  - **window** (default): dark background, big headline with a lime section tag, date line, and a white "window" card
    with a lime header bar (section name and •••), the subdeck and a rounded photo inset. Footer: @skor.africa and a
    lime skor.africa/news pill.
  - **fade**: full photo fading into black, section label, headline with the closing phrase highlighted in lime,
    #SKORAfrica hashtag strip with date, social footer.
  - **story**: lime background with a faint SKÔR pattern, logo and section pills, white card with the SKOR Newsroom
    source line and date, headline, rounded photo, fading subdeck, black footer pills.
  - **lime**: the v367 card (cover photo, lime headline card with date, black label and subdeck).
- Instagram posts rotate: window, fade, window, story, window, lime (window every other post).

## After upload
Apply `supabase/migrations/20261216120000_instagram_news_card.sql` (Claude does this once you confirm the upload).
It makes Instagram jobs use `https://skor.africa/news-card.php?slug=…&t=<template>&v=…` instead of the raw cover.

## Check
- https://skor.africa/news-card.php?slug=human-kinetics-cosit-freshers-cup-2026-champions&t=window (also fade, story, lime)
