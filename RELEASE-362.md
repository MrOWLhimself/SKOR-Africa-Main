# Release v74.6.362: installed app taps work again

- Fixed: in the installed app (PWA), nothing could be tapped after launch. The launch splash used one effect for
  both of its timers; when it moved to the fade-out phase, React's cleanup cancelled the timer that removes it, so
  an invisible full-screen layer (opacity 0, z-index 9999) stayed on top and swallowed every tap. Each phase now has
  its own timer, the fading splash ignores taps, and a 4-second safety timer always removes it.
- Fixed: the homepage `Link` header (v361) was sent with literal backslashes around the quoted values.
