# SKOR Africa v74.6.381: news score charts and manual Instagram sharing

Upload `SKOR-Africa-v381-dist.zip`. It includes every change from v376 to v380.

## Score chart in news stories
- New **Chart** button in the story editor toolbar opens a form: title line, two teams (name, final score, note such as "Champions", crest upload), periods (quarters, halves, halves + extra time, sets, or custom up to 12), the numbers for each period, and a caption/source line. A live preview shows the chart before it is inserted.
- **Fill from a SKOR match**: paste a match link to fill team names, crests, score and title. Goals per half are filled only when every goal in that match has a recorded half; otherwise the editor types them.
- The chart is stored in the story as a `[score-chart ...]` line. Put the cursor on that line and press Chart again to edit or remove it.
- On the article page it draws as a light SVG bar chart (no chart library). The team that won each period is shown at full colour. It redraws at the real screen width so labels stay readable on phones, and has a hidden table for screen readers. The server copy of the article leaves it out, like the other widgets.

## Share to Instagram by hand
- Instagram is already set not to share automatically, so stories only go to Instagram when you choose.
- New Instagram button on every published story in Newsroom CMS (publishers only), and "Share this story now" buttons in the story editor's Social tab (Instagram and Facebook).
- The dialog lets you pick the card design (Window, Fade, Story, Lime, or cover photo) and write a caption, then asks a second time, "Yes, post it on Instagram now", before anything is posted. The scheduled worker delivers it within about a minute and the dialog shows "Posted to Instagram" with a link to the post.
- Safeguards: a story already posted to Instagram cannot be posted twice; a story already being sent is refused; a failed or cancelled attempt can be tried again; the story must be published on SKOR first.
- Backend: `newsroom-social` edge function v14 adds the `post_status` and `share_now` actions. It is already deployed. No database change.
