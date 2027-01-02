# Public interface review

Checked on 2 January 2027 against the build on `http://localhost:3000`, light theme, in Chrome. The defects were recorded before any code was changed, then fixed and retested the same day. Visual refinements are not listed here.

## Confirmed defects

### 1. Navigation menu is invisible on every page except the homepage

- **URL:** every public page with the navy header strip, for example `/formats`
- **Viewport:** 390 x 844; affects all widths up to 1280, where the menu button replaces the links
- **Steps:** open `/formats`, press the menu button
- **Expected:** the navigation links appear
- **Actual:** the button changes to a cross, but no links can be seen. The header strip hides anything that extends below it.

### 2. "Open watermarked PDF sample" cannot be seen

- **URL:** `/formats/texas-ufm`, `/formats/federal`, `/formats/plain-verbatim`
- **Viewport:** all, light theme
- **Steps:** look below "Illustrative sample." in the Sample transcript panel
- **Expected:** a readable link to the PDF
- **Actual:** navy text on the same navy, contrast 1.00. The link works if you happen to click it.

### 3. Keyboard users cannot reach the sign-in dialog

- **URL:** any public page, for example `/services`
- **Viewport:** 1280 x 900
- **Steps:** press Sign In, then press Tab repeatedly; press Escape
- **Expected:** focus moves into the dialog, stays there, and returns to the button on closing
- **Actual:** focus stays on the page behind. All 14 Tab presses landed outside the dialog. Focus is lost on closing and when switching to Reset password. The page behind also scrolls.

### 4. Sign-in dialog is cut off on short screens

- **URL:** any public page, for example `/services`
- **Viewport:** 844 x 390 (phone held sideways)
- **Steps:** press Start an Order
- **Expected:** the dialog fits or scrolls
- **Actual:** it runs from -2 to 393 pixels on a 390-pixel screen and cannot scroll. An error message, sign-in code or Google button makes it taller still.

### 5. Navigation menu stays open

- **URL:** `/formats`
- **Viewport:** 390 x 844
- **Steps:** open the menu and press Escape; or open it and press Sign In
- **Expected:** the menu closes
- **Actual:** Escape does nothing, and the menu is still open behind the sign-in dialog

## After the fixes

| Defect | Retest |
| --- | --- |
| 1. Invisible menu | All 7 links visible on `/formats` at 390 |
| 2. Invisible PDF link | White on navy, and all three PDFs open |
| 3. Keyboard focus | Starts in the email field, 0 of 14 Tab presses leave the dialog, returns to the button on closing |
| 4. Dialog cut off | Runs from 12 to 378 on a 390-pixel screen, and scrolls when taller |
| 5. Menu stays open | Closes on Escape and when Sign In is pressed |

Not tested: a real sign-in, account, order, message or Google sign-in. Those steps were checked with simulated server replies, except Google sign-in, which was only checked for its error page.

## Checked, no defect found

- All 30 different links on the public pages open, including the three PDF samples.
- No page scrolls sideways at 390 or 1280.
- Empty sign-in, reset and create-account forms show their messages.
