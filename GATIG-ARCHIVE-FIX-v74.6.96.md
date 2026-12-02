# v74.6.96 GATIG archive fix

The completed GATIG page used gameId outside the component where it was declared. Its sponsor slot now uses the passed game.id.

The production build now checks public Games, institution, landing and sponsor components for undefined variables.

Validation: 25 automated tests, five competition synchronization source checks, production build and asset integrity check passed.

Chrome's beforeinstallprompt notice is expected while the custom Install button holds the install prompt. Clicking Install invokes prompt(). It is separate from the GATIG crash.

Deployment: upload all contents of the dist archive together into Hostinger public_html, including .htaccess. This release has no database changes.
