# Build Spec: AI-Powered Interactive Employee Induction Platform

Version 1.1 · 25 November 2026

> **Changes from v1.0 (requested 25 Nov 2026):**
>
> - **No Docker.** Local development uses the PostgreSQL already installed on the machine.
> - **No single sign-on for now.** Authentication is the dev email-only provider behind the `AuthProvider` interface. SSO moves to "later".
> - **Avatar motions and emotions.** Scripts are stored as segments, each with an emotion and a gesture (Section 7.1).

> **Changes from v1.1 (requested 25 Nov 2026, "build end to end, free speech, own avatar"):**
>
> - **Built-in presenters replace Azure avatar video.** Each avatar is an SVG character drawn and animated in the browser (`apps/web/src/avatar`): 9 emotions drive the face, 15 gestures drive the arms and head, and the mouth moves with speech. An avatar stores its look (`appearance`), voice profile and manner instead of Azure character settings.
> - **Free speech replaces Azure AI Speech.** Scripts are spoken by the browser's own voices (Web Speech API, `apps/web/src/speech/narrator.ts`). No key and no cost. Voice quality depends on the browser and operating system; with no voice available the player falls back to a silent, captioned run at speaking pace.
> - **Quiz "clips" are spoken lines** (`{ text, emotion, gesture }`), not video files.
> - **Not built because nothing needs them now:** the avatar job pipeline (pg-boss, `StorageService`, batch synthesis), Howler and Lottie. Sound effects and music are synthesised with the Web Audio API. The `MediaAsset` and `AvatarJob` tables remain in the schema, unused. Sections 5, 11 and M6 below describe the original Azure design and are kept for reference only.
> - **All milestones were built in one pass** at the user's request (no stop between milestones).

> **Changes from v1.2 (requested 25 Nov 2026, "Admin panel and HR panel"):**
>
> - **New `ADMIN` role and Admin panel (`/admin`).** The admin designs presenters, sets and updates content, manages the follow-up questions (the question bank), runs the review workflow, uses the AI assistant, and creates sign-in details for HR and other staff. The admin also sees every HR report.
> - **`HR_ADMIN` is now the HR panel (`/hr`), shown as "HR".** HR invites candidates and reads the dashboard and reports. HR no longer edits content, presenters or accounts. Where sections below give `HR_ADMIN` content or user management, read `ADMIN`.
> - **Candidate invitations.** HR enters an employee id and an email (name optional, otherwise taken from the email). The system creates the candidate, sets a default password and creates an invitation link (`/invite/:token`, valid 14 days). HR shares the link, the sign-in details, or both. HR can issue a new link or a new default password, and block a candidate.
> - **Password sign-in.** `POST /auth/login` takes email and password. A system-set default password must be replaced at first sign-in; nothing else opens until it is. Passwords are stored as scrypt hashes and invite tokens as SHA-256 hashes; the readable values are returned once and never logged. The one-click email sign-in is now `POST /auth/dev-login` and exists only in development.
> - **Candidate performance.** The Performance report shows, per candidate, sessions attended and right and wrong answers; a candidate's detail view (`GET /dashboard/employees/:id`) lists every session and every question with its outcome.
> - **New endpoints:** `/auth/invite`, `/auth/change-password`, `/hr/candidates` (list, create, `:id/invite`, `:id/reset-password`, `:id/active`), `/admin/users/:id/reset-password`.
> - **Not built:** sending the invitation by email. HR copies the link or the ready-made message and sends it through their own channel.

> **Changes from v1.3 (requested 25 Nov 2026, "2D AI-powered animated character"):**
>
> - **Presenters are now fuller 2D animated characters**, still drawn in the browser with no outside service or artwork: shaded face and outfit, irises that follow a gaze, eyelids and lashes, breathing, a slight head turn toward where the presenter points or looks, and a brow lift and nod on stressed words (long words, numbers, exclamations).
> - **Cartoon drawing style (default).** `appearance.style` is `cartoon` (TV-cartoon look: big head, thick ink outlines, flat colours with one hard shadow, big oval eyes, squash and stretch) or `classic` (the shaded look). The cartoon presenter is full-body (sweater, trousers in the new `appearance.pants` colour, shoes) and rigged like a cut-out puppet: round shoulder and elbow joints keep the sleeves attached at any angle, hands have a palm, thumb and fingers, the shoulders lift on raised arms and shrugs, and the upper body leans into each gesture and shifts its weight while idle (`apps/web/src/avatar/body.tsx`). Existing presenters become cartoon automatically; admins can switch on the Presenters page. The characters are original designs, not copies of any existing cartoon character.
> - **Lip-sync from visemes.** Each spoken word is turned into a timed sequence of 14 mouth shapes (now `apps/web/src/character/visemes.ts`): lips close on M/B/P, teeth touch the lip on F/V, lips round on O/U/W and spread on E/S. If a browser voice gives no word timing, the mouth falls back to a generic talking rhythm.
> - **"Direct with AI".** In the script editor (Content and AI assistant pages) an admin can ask Azure OpenAI to choose the emotion and gesture for every segment of an existing script (`POST /admin/ai/direct`). The words are never changed, nothing is saved until the admin saves the step, and the usual review workflow still applies. The button appears only when the AI assistant is configured.

> **Changes from v1.4 (requested 25 Nov 2026, "Advanced 2D cartoon character animation system"):**
>
> - **New character engine (`apps/web/src/character`)** replaces the old avatar drawing. Original designs only; no existing cartoon characters are copied. No new dependencies (no GSAP): own SVG rig and animation code.
> - **Skeletal rig.** A flat `Pose` record (`pose.ts`) holds every animatable value. `rig/skeleton.ts` solves it into joints: pelvis, spine, neck, head; shoulder, elbow and wrist on each arm (forward kinematics, or two-bone IK to reach a point); hip, knee and ankle on each leg (IK to planted feet, so hips can sway and the body can crouch, jump and sit). Limbs are drawn as joint-circle hulls, inked in two passes, so joints never show gaps.
> - **Hands** have a palm, a thumb and four fingers that curl separately (open, relaxed, fist, point, wave, thumbs up, counting 1 to 3, presenting) and show the palm or the back.
> - **Face:** eyes with lids, lashes, pupils and gaze; brows; nose; a mouth shaped by smile, open, wide and round values, with teeth and tongue; jaw; blush, tears and sweat. Expressions: normal, talking, friendly, happy, cheerful, excited, laughing, proud, hopeful, encouraging, empathetic, sad, crying, serious, angry, surprised, confused.
> - **Clothing as separate parts:** tops `polo`, `tee`, `sweater`, `shirt` (tucked, with belt) and `jacket` (with inner shirt and lapels); short or long sleeves with cuffs; bottoms `trousers`, `shorts` or `skirt`; socks and shoes. `appearance` gains `figure` (masculine or feminine, defaulting from the voice gender), `build` (slim, regular, broad), `top`, `bottom` and `shoes` colour; `style` is removed. Stored as JSON with defaults, so no migration.
> - **Animation:** keyframe and procedural clips (`anim/clip.ts`) on three mixer layers (body, gesture, face) with crossfades and priorities (`anim/mixer.ts`). Body clips: idle, walking, running, walkIn, walkOut, jump, sit, stand. Gesture clips cover every stored gesture plus listen, laugh, cheer, scratchHead, greet and a talking beat.
> - **Controller** (`controller.ts`): `play(name)`, `stop()`, `setExpression(name)`, `lookAt(target)`, `blink()`, `setSpeaking()`, `speakWord(text, ms)`. It adds breathing, blinking, glances, emphasis and viseme lip-sync with jaw movement, and skips big moves for viewers who prefer reduced motion.
> - **Player:** the presenter walks in at the start of each module and out at its end, listens while the learner answers, jumps and cheers on a right answer and scratches their head on a wrong one.

> **Changes from v1.5 (requested 26 Nov 2026, "separate candidate landing page"):**
>
> - **Two sign-in pages.** `/candidate` is the candidate landing page (email and password); `/login` is for Admin, HR and Legal staff. `POST /auth/login` takes an optional `portal` (`candidate` or `staff`) and refuses accounts that belong to the other page. Signing out returns each person to their own page, and signed-out visitors to candidate pages are sent to `/candidate`.
> - **Invitation links land on the candidate page.** `/invite/:token` greets the candidate by first name (`POST /auth/invite/check`, which signs nobody in) and starts the induction when they click "Start my induction" (`POST /auth/invite`). A link that has expired or been replaced shows the email-and-password form instead.
> - **Sign-in details name the right page.** `CredentialsDto.signInUrl` is `/candidate` for candidates and `/login` for staff, and the ready-made message includes it.

> **Changes from v1.6 (requested 27 Nov 2026, "ShiftEVA agent blueprint: build accordingly"):**
>
> - **Blueprint.** The platform is restructured around a rule-based **Orchestration agent** and five subprocess agents: SP1 Initiate onboarding and create learner context; SP2 Build avatar conversations and interactive experience (Tier-2 Policy & Safety gate); SP3 Governance, approval and publishing (Tier 2); SP4 Deliver the avatar-led session; SP5 Finalize, handover and continuous improvement. It is built in agent milestones A1-A5 (Section 13); all five are built. Only presenters (2D characters, or since v1.8 realistic 3D models of fictional people) present anything: AI prompts and conversations never use real people or likenesses.
> - **A1 (built): Orchestrator, controls, telemetry and SP1.** Every agent runs through `Orchestrator.run` (`apps/api/src/agents`), which checks the kill switches (the orchestrator's stops every agent) and the per-agent rate breaker, then writes one **STS Core telemetry** record (`AgentRun`: sts_version, run_id, process, agent_id, platform, telemetry_class, data_classification, event_type, timestamp, duration_ms, outcome, hitl_required/tier, policy_ids, error_code). Telemetry details hold codes and counts only. Inviting a candidate is the enrollment event: SP1 validates and normalizes the record, decides eligibility (`ELIGIBLE`, `PENDING`, `INELIGIBLE`, with rule codes), selects the published modules and routes each topic to a presenter, then upserts a `LearnerContext` idempotently on (enrollmentEventId, employeeId). Blocking or unblocking re-evaluates. A business unit can name a **representative presenter** who presents its `bu-<slug>` topics. Admin page `/admin/agents`; business units page `/admin/business-units`; HR's Candidates list shows eligibility.
> - **A2 (built): SP2 Experience agent.** Script segments gain an optional `speakerId` (another presenter speaks that line, so a step becomes a conversation; the player brings each speaker on stage) and an `action` tag (`WALK_IN`, `GREET`, `JUMP`, `CHEER`, `LAUGH`, `LISTEN`, `SCRATCH_HEAD`). Admins draft a conversation for up to three presenters from source text (Agents > SP2 Experience); the injection guard refuses instructions hidden in the source, the speaker policy keeps only chosen presenters, and the validation suite (confidentiality, credentials, financial figures, personal contacts, evidence placeholders, unsupported claims, AI residue, referential integrity, checkpoint schema, engagement, segment length) produces a remediation package. Drafts wait at the Tier-2 Policy & Safety gate: nothing changes content until a person approves, and an approved draft returns the module to draft. Sending a module for review runs the same suite and is refused while blocking issues remain.
> - **A3 (built): SP3 Governance agent.** Approving a module runs the policy checks, classifies risk (`LOW`/`MEDIUM`/`HIGH`; policy or acknowledgment modules, confidentiality findings and AI-drafted changes raise it) and decides `APPROVED`, `APPROVED_WITH_REMEDIATION` or `REJECTED` (back to draft). High risk needs an **independent verifier** (anyone other than the approver, Admin or Legal) before publishing. Publishing writes an entry to the **version registry** (`ModuleVersion`: manifest, SHA-256 manifest hash, risk, decision), which a database trigger makes append-only. Content published before the registry existed (seed, reset) is registered as a baseline at startup. Governance page for Admin (Agents tab) and Legal (`/admin/governance`).
> - **A4 (built): SP4 Session agent.** Learners are shown a module only when it matches its registered manifest; anything unregistered or changed outside the workflow is refused (403) and recorded (`UNREGISTERED_CONTENT`, `MANIFEST_DRIFT`). Unit representatives present `bu-` topics; conversation speakers are limited to known presenters. Each finished step writes `SessionEvidence` (transcript, expressions, checkpoint result) tied to the manifest hash, inside the progress transaction; each finished module emits an evidence package event.
> - **A5 (built): SP5 Finalize agent.** On completion it confirms the terminal checkpoint, locks eligibility (idempotent), classifies evidence integrity (`VALID`, `INCOMPLETE`, `INVALID`) and records a `Completion` with evidence pointers and digest. A **certificate** (serial `LS-IND-YYYYMMDD-…`, printable on the completion page) is issued only when evidence is valid; only invalid evidence raises an `EXCEPTION` handover (Tier-1 notify); incomplete evidence (for example inductions finished before evidence capture) gets no certificate. Insights: handover counts, drop-off and stalled candidates per module, time per step, agent latency (average and 95th percentile) and the drift monitor. This brings the Phase 2 certificate forward.
> - **Representatives are presenters.** Unit representatives are configured by admins from the presenter list. Module 2 is presented by the two founders themselves (Rajamannar Abboy, Ramki Ramakrishnen; names and titles as published on levelshift.com), drawn as generic 2D cartoon characters, never realistic 3D and never a likeness; their first-person scripts need the founders' sign-off (open item 8). Module 3 is presented by the culture representative (Zara). No other real employee is a presenter.

> **Changes from v1.7 (requested 27 Nov 2026, "photorealistic human avatar upgrade"):**
>
> - **The "2D only" rule is lifted.** A presenter can now be shown as a **realistic 3D person** (`appearance.realistic: 'male' | 'female'`), set on the Presenters page ("Presented as"). Models must be fictional people: no scans or likenesses of employees or other real people. Thumbnails, and any device without WebGL or without the model files, keep the presenter's 2D character.
> - **New dependency: `three`** (Three.js, plus `@types/three`), loaded only when a realistic presenter is on screen. No React Three Fiber or drei; lighting is generated locally (no HDR download).
> - **Engine (`apps/web/src/character3d`).** `locomotion.logic.ts` (acceleration-limited movement with facing separate from travel direction, walk-to-point, directional blend space, playback rate matched to ground speed), `posture.logic.ts` (standing, sitting down, seated, standing up, full-body one-shots), `rootMotion.ts` (measures and strips clip travel and turning), `rig.ts` (bone discovery for Mixamo, Character Creator and Rigify names; retarget by name; upper/lower split), `AnimationController.ts` (AnimationMixer base layer with synchronised walk phase and crossfades, upper-body overlay for talk and gestures), `facial.ts` (blink, expressions, Oculus or ARKit viseme lip-sync from `character/visemes.ts`, jaw-bone fallback), `ik.ts` (two-bone leg IK, ground clamp, pelvis drop), `AvatarController.ts` (ties it together; lean into turns and acceleration, breathing, head stabilisation, head/eye tracking with eye contact), `AvatarScene.ts` (PBR material touch-ups, ACES tone mapping, sRGB, image-based lighting, soft shadows, framing), `HumanAvatar.tsx` (same props as `Avatar`).
> - **Assets are not shipped.** Rigged GLB characters and motion-capture clips (for example Mixamo) go in `apps/web/public/avatars3d/` and are listed in `manifest.json` (README and `manifest.example.json` there; binaries are git-ignored). Missing clips use fallbacks (backward walk = forward walk reversed; strafe and run fall back to the forward walk) or do nothing, and are reported.
> - **Dev lab** at `/dev/avatar3d` (staff app, development only): buttons and keyboard (WASD, Shift, Q/E, X, Space, T, V, G, C), live state and blend weights, treadmill mode, IK and eye-contact toggles, found/missing clip report.

> **Changes from v1.8 (requested 30 Nov 2026, "motion like a human, make my avatar realistic"):**
>
> - **3D cartoon presenter (`appearance.toon3d`), no asset files.** Engine in `apps/web/src/toon3d`, ported from the user's three.js walk demo: each presenter's 2D character (or its appearance fields) built in 3D from primitives with cel shading and ink outlines (`looks.ts` has a 3D look for each of the 20 characters; `build.ts` builds hair, clothes, face and hands with separate fingers).
> - **Human motion** (`gait.logic.ts`, tested): planted feet placed by two-bone leg IK, one gait clock (60% stance), steps land ahead of the body, cadence rises with speed, heel-to-toe foot roll, hip sway and drop, counter-rotating shoulders, arms swinging with the opposite leg, and a settling step on stopping. In the player the presenter walks in from the side, turns to face the audience, idles with a weight shift, and walks off at the end.
> - **Presenting** (`poses.logic.ts`, tested): every script gesture and player action (wave, point, count, think, applaud, cheer, jump, listen, scratch head…), open-hand talking beats while speaking, emotion faces (smile, brows, lids, head tilt), blinking, eye contact with glances, nods on stressed words, and viseme lip-sync from `character/visemes.ts`.
> - **Order of preference:** realistic model (if its files exist) > 3D cartoon > 2D drawing. **Every presenter is a 3D cartoon by default** (founders included, as generic cartoons, never likenesses); an admin can choose "2D character" on the Presenters page (`toon3d: false`). Thumbnails, the Presenters page card grid and devices without WebGL show 2D.
> - **Dev lab** at `/dev/toon3d` (development only): character picker, moves, gestures, emotions, talk; `?bare&c=<id>&act=<names>&t=<s>` freezes a frame for screenshots.

> **Changes from v1.9 (requested 30 Nov 2026, "no 2D anywhere, 3D avatar; work on mouth movement, face look, clothes"):**
>
> - **Every presenter is 3D everywhere.** The "2D character" choice is removed from the Presenters page (`toon3d: false` is ignored). Thumbnails, the Presenters card grid and the character picker show still 3D pictures, rendered one at a time by a short-lived presenter and cached for the session (`toon3d/snapshot.ts`, `ToonStill.tsx`), so a page of thumbnails never holds more than one extra WebGL context. The 2D drawing remains only as the fallback without WebGL.
> - **Mouth** (`toon3d/face.logic.ts`, tested): a real opening between upper and lower lips, rebuilt from every viseme field (open, wide, round, teeth, tongue, tuck): upper teeth and tongue inside the opening, rounded lips for O/U/W, teeth on the lower lip for F/V, lips pressed for M/B/P, the chin dropping with the jaw, a grin showing teeth, dimples on a big smile and a lower-lip shadow. Lips close faster than they open. Without word timing the mouth cycles through plausible shapes instead of a sine wave.
> - **Face:** lower lids that the cheeks lift on a real smile, lids built on a unit sphere so a blink covers the whole eye, eyes slightly more open, a darker iris rim and a second catch-light, a softer nose with nostrils, and a cool rim light.
> - **Voice and mouth in step** (`speech/lipTiming.ts`, tested). The mouth moves only while the voice is actually sounding (`PresenterView.voiced`, from the utterance's start and end), so it is still before speech begins and between sentences. Each word's mouth time comes from the voice's own pace, learned per voice from the gaps between reported words and from each sentence's real length (pauses left out). Voices that report no words get a word clock that steps through the real words of the sentence at that learned pace, so the mouth shapes follow the actual text. Between words the lips rest instead of babbling.
> - **Clothes:** jackets get lapels, a breast pocket, pocket flaps, buttons, a shirt collar, placket and buttons, and a belt with buckle; pullovers and hoodies get raglan seams and a ribbed hem; sleeves fold at the elbow; trousers get a pressed crease, fly and front pockets; skirts get pleats.

> **Changes from v1.11 (requested 2 Dec 2026, "build my 3D character like these game characters"):**
>
> - **Semi-realistic 3D presenters.** The 3D cartoon (`toon3d`) moves from a big-headed cartoon to game-art proportions. The reference screenshots were used only for general traits; no game character, logo, weapon or tattoo is copied, and presenters stay fictional.
>   - **Figure:** about 1.62 m tall, with the head about 1/6.6 of the height, a short neck and a compact torso. Legs are 0.36 + 0.36 m (`GAIT`), and walking speed, cadence and reach are rescaled to match. The shoulders are flatter, the upper arm 0.27 m and the forearm 0.24 m, so fingertips reach mid-thigh. Women have narrower shoulders and a slimmer neck.
>   - **Face:** a sculpted head (`build.ts`, `skull` and `relief`). It has a brow ridge, eye sockets, cheekbones (with hollows below on men), temples, a nose with a bridge, tip and nostril wings, a muzzle, lips, a chin and, on men, a jaw angle. The face divides into thirds (brows, nose base, chin). Eyes are adult-sized and set in their sockets, with a lid crease, a resting upper lid over the iris, finer lashes and smaller catch-lights. Brows lie on the ridge, full at the inner end. Other details are smile lines, ears flat to the head (helix rim, shaded bowl, lobe), and a faint stubble shadow on men without a beard. The mouth logic (`face.logic.ts`) is unchanged and mapped onto the new face (`mp`).
>   - **Neck and hair:** neck muscles, and an Adam's apple on men. Hair sits closer to the head, with an adult hairline (receding slightly at the temples on men) and fine strands in two shades for texture.
>   - **Clothes:** a new `shirt` top, an open short shirt over a tee with a camp collar, buttons, a breast pocket and sleeves rolled to the elbow (Liam and Lucas). Trousers are full length with a break over the shoe, shoes are lower and narrower, and skirts are knee length.
>   - **Rendering:** soft shading from a smooth light ramp and thin outlines instead of flat cel bands and thick ink. The stage frame is 1.8 m; portraits frame the head and shoulders more tightly.

> **Changes from v1.10 (requested 2 Dec 2026, "candidate gets two options: attend induction session and policy chatbot"):**
>
> - **Two choices on the candidate welcome page (`/welcome`):** "Attend induction session" (start, resume or summary, as before) and "Interact with Policy Chatbot" (`/policy-chat`).
> - **Policy chatbot (a text-only first part of Phase 2 "Ask the Avatar").** `POST /policy-chat` (candidates only) takes a question and up to 6 earlier turns. It answers **only from published content**: the narration and acknowledgment text of PUBLISHED modules. Quiz questions are never included, so it cannot give away answers. Retrieval is keyword ranking (`learner/policy-chat.logic.ts`, tested), because pgvector is still not enabled. Azure OpenAI writes a short answer from the matching passages (data only, injection guard, no personal details) and names its sources. Without Azure OpenAI, or if the call fails, the bot shows the best-matching passage instead. Questions that try to change its instructions are refused, and questions the content does not cover are sent to HR. Nothing is stored (the chat history stays in the browser) and each candidate can ask 12 questions a minute. The host presenter can read answers aloud through the browser's voices. No WebRTC avatar and no new dependency.

> **Changes from v1.12 (requested 2 Dec 2026, "male avatars should look male, female avatars female"):**
>
> - **Body by figure** (`toon3d/figure.logic.ts`, tested): men have a V-taper (broad shoulders and chest over narrow hips), thicker neck, arms and wrists, larger hands and feet, and trainers. Women have narrower, softer shoulders, a defined waist over wider hips, a modest bust (the top's cloth swells over it and its details follow), slimmer arms and shaped calves, smaller hands with slender fingers, a slightly smaller head, larger eyes, fuller lips, a smaller nose, a softer jaw, and slim flats with a low block heel (bare ankle under trousers).
> - **Posture and walk by figure:** men stand wider, swing their arms wider and turn their shoulders more; women stand with feet closer and the weight resting on one leg, a slight head tilt, arms carried closer, and walk with steps near one line and more hip sway and roll.
> - **Details:** nails (rose-tinted on women), women's jackets and shirts button on the other side.
> - **Figure follows the voice:** a presenter with no figure set gets a female body for a female voice and a male body for a male voice (3D and the 2D fallback).

> **Changes from v1.13 (requested 2 Dec 2026, "every avatar has different clothes, not always a hoodie or jacket"):**
>
> - **More 3D tops** (`ToonTop`, `toon3d/looks.ts`, drawn in `toon3d/build.ts`): besides the jacket (blazer, varsity, zip hoodie), open shirt and pullover (crew neck, hoodie), there are a crew sweater with the shirt collar showing, polo and tee (short sleeves), turtleneck, button-up shirt with an optional tie, V-neck sweater vest over a long-sleeve shirt, and an open cardigan over a tee.
> - **The 20 characters' clothes are spread across these:** 3 jackets and 2 hoodies (was 13), the rest one or two each.
> - **Built presenters:** the appearance's `top` maps to its own 3D garment (polo, tee, sweater, shirt as button-up, jacket, vest) instead of jacket or pullover.

> **Changes from v1.14 (requested 2 Dec 2026, "work on every minute detail of the avatar, male and female"):**
>
> - **Skin:** painted per vertex (`skinPaint`): flush on cheeks and nose, soft shade in the eye sockets, beside and under the nose, under the lower lip and along the jaw, warmer shadows; a shaded throat with neck muscles (and an Adam's apple on men).
> - **Face:** a nose with a bridge, rounded tip and small wings; a stronger chin and wider jaw on men, a softer taper on women. Eyes have a textured iris (fibres, darker rim, soft pupil) under a domed cornea, a lid shadow on the eyeball, a pink inner corner, a slight upward tilt (more on women), lashes by figure, and brows made of hair. Lips are shaped meshes with a cupid's bow and a fuller lower lip (`lipHeights`, tested), tinted from the skin tone; they thin as the mouth opens or spreads.
> - **Body:** shoulders flow into the arm with no puff; men's arms are a little heavier, women's slimmer; knuckles and smaller nails.
> - **Clothes:** button-up shirts are tucked into a leather belt with buckle and loops (a waistband on skirts); other tops have a turned-up, stitched hem or a ribbed band; a collar stand around the neck; armhole seams; cuffs by garment (blazer with shirt cuff and buttons, shirt cuff with a button, ribbed knit); a tie with a wedge knot; a wristwatch on bare left forearms; trouser side seams, knee folds and back pockets. Leather matches dark or brown shoes.
> - **Motion:** the head drifts slightly at rest and more while talking, the eyes make small darting moves, blinks close fast and open slower, the upper lid follows the gaze, the lower lids rise with a smile, and resting fingers shift.

> **Changes from v1.15 (requested 2 Dec 2026, "remove stage colour; add options for skin colour, clothes, hair style, everything"):**
>
> - **Look editor on every presenter** (`admin/AvatarsPage.tsx`): the presenter dialog has one Look section whether a character is picked or not. Body and skin (figure, build, skin colour with ready tones, eye colour, freckles), hair (17 styles including hijab, cap and beanie, hair colour, headwear colour, beard on men), clothes (10 tops, top colour, shirt underneath, hood, tie and its colour, trousers / shorts / skirt, bottoms, socks or tights, shoes) and accessories (glasses and frame colour, earrings). The preview updates as you change it.
> - **Stored as changes only:** `appearance.look` (`AvatarLookSchema`) holds just the parts the admin changed; `customise` in `toon3d/looks.ts` (tested) applies them over the character's look. Picking another character, or "Reset to the character's look", clears them. Parts that no longer fit are dropped (hood off a jacket or pullover, tie off a button-up or vest, beard on a feminine figure), and a recoloured top gets matching trim and a shirt underneath in a different colour.
> - **Stage colour removed from the dialog.** `themeColor` stays on the presenter (it still tints the player's progress bar and tags and the card backdrop) and keeps its current value; new presenters get the default.
> - The 2D drawing shown without WebGL does not show these changes for a ready-drawn character.

> **Changes from v1.16 (requested 2 Dec 2026, "option to unlock all induction modules, restrict the induction session, or restrict the policy bot"):**
>
> - **Access per candidate:** the Candidates page has an Access button on each row with three options, saved together (`PUT /hr/candidates/:id/access`, audited as `candidate.set-access`): unlock all induction modules, restrict the induction session, restrict the policy chatbot. Anything changed from the default shows as a note under the candidate's name. Stored on `User` (`inductionAccess`, `policyChatAccess`, `modulesUnlocked`; defaults: allowed, allowed, in order).
> - **Unlock all modules:** the candidate can start any unfinished module from the player's Modules menu (`POST /modules/:id/open` makes it the current module). Finishing a module moves to the next unfinished one; the induction is complete only when every module is done. A module left part-way starts again from its first step.
> - **Restrict the induction session:** the server refuses the module steps, progress, questions, answers and acknowledgments (403); the welcome page shows the session as not open. Progress is kept. The summary and certificate of a finished induction stay readable.
> - **Restrict the policy chatbot:** `POST /policy-chat` is refused (403) and the welcome page shows it as not available.
> - `GET /induction` returns `access`, so the candidate app shows only what is allowed; the server enforces every rule.

> **Changes from v1.17 (requested 2 Dec 2026, "use the LevelShift logo; give options for the policy chatbot and induction session" for staff's personal use):**
>
> - **Logo:** the Admin, HR and Legal sidebars show the LevelShift wordmark (`components/Logo.tsx`, shared with the sign-in page) above the panel name.
> - **For me:** every staff sidebar has a "For me" group with **Induction session** (`/induction`) and **Policy ChatBot** (`/policy-chat`). Staff take the induction and use the chatbot for themselves in the staff app, on the same full-screen pages as candidates, with a "Back to panel" button. Staff have no welcome page: the sidebar links open the player and the chatbot directly, and leaving either (Save and exit, Back to panel, finishing a replay) returns them to their own Admin or HR panel. The learner API routes accept Admin, HR and Legal as well as candidates; staff progress, answers, acknowledgments, feedback and completions are kept under their own account.
> - **Reports stay candidates only:** the dashboard (including the acknowledgments report), Candidates, Performance, Feedback and the SP5 handovers and insights count candidates only, so staff runs never appear in them.

> **Changes from v1.18 (requested 2 Dec 2026, "when the business units come up, each representative comes and tells about themselves and their work; Gana presents AI COE"):**
>
> - **Representatives present their own unit.** In Module 6, Kabir opens and closes; each `bu-<slug>` step is presented by that unit's representative, in the first person (who they are, then what the unit does). Default representatives: Selva Pandian (Cloud Practice), Kumar Vellore (Data, Analytics & Enterprise Intelligence), Neha (Microsoft Business Applications; a fictional presenter, as the unit has no named leader), Gana (AI COE) and Madhavi Parimelazhagan (Business Process Services). Like the founders, unit leaders are generic 3D cartoon characters, never likenesses or realistic 3D.
> - **Defaults:** `BUSINESS_UNITS[].rep` in `seed-content.ts` names each unit's presenter; the seed sets `representativeAvatarId`, and "Reset to default" creates any missing representative and assigns it to a default unit that has none (an admin's choice is kept). Each unit step also carries its representative as the step presenter, so it plays correctly even with no representative set. The default unit formerly named "Enterprise AI" is now "AI COE" (slug unchanged).

> **Changes from v1.19 (requested 3 Dec 2026, "remove certification"):**
>
> - **No completion certificate.** The completion page no longer shows a certificate; `GET /certificate`, `CertificateDto` and the serial are removed, and the Agents page's Finalize tab has no Certificate column. Migration `20261203100000_remove_certificates` drops `Completion.certificateSerial` and `Completion.issuedAt`.
> - **SP5 is otherwise unchanged:** terminal checkpoint, eligibility lock, evidence integrity, evidence digest and pointers, handover status (`READY` now means valid evidence) and exception escalation. Where the A5 note above or Section 13 mention a certificate, this note replaces them; certificates are back to "not planned".
> - **Dialogs:** confirmations and prompts use the centred in-app dialog (`components/dialogs.tsx`) instead of the browser's pop-ups, and `Modal` is centred.

> **Changes from v1.20 (requested 4 Dec 2026, "match the polish, clothes, hair and collars of the reference 3D cartoon pictures"):**
>
> - **Polished film finish for the 3D cartoon presenters.** Parts are physically shaded (`MeshPhysicalMaterial`) under a studio setup (room environment for reflections, warm key with the floor shadow, cool fill, two rims, neutral tone mapping) instead of the toon ramp; the ink outlines are off (`OUTLINE_K = 0`; the thin lines of v1.12 come back above 0).
> - **Surface finishes** (`toon3d/finish.logic.ts`, tested): each part gets one from the look colour it uses or a shade of it: suiting `weave` (blazers, trousers, skirts: fine twill relief and a heathered tone, drawn in the shader, fading below pixel size), ribbed `knit` (sweaters, vests, cardigans, turtlenecks), soft `cloth` with a sheen (shirts, tees, hoodies), `silk` ties and lips, glossy `hair` (with a top coat), polished `leather` shoes and belts, `metal` buckles and earrings, `gloss` buttons and glasses. White trainers that share the shirt white stay matte.
> - **Details:** eyes about 12% larger (`EYE_FILM`) with wet, glossy sclera and iris; shirt collar points stand proud of the chest and cast a shadow; ties have a rounded blade and a fuller knot; belt buckles are bevelled brass frames with the belt and prong showing; the seat is a shade darker so the crotch reads as a fold.

---

## 0. Instructions for Claude

- **Role:** You are the lead full-stack engineer building this application from scratch.
- **Order:** Build milestone by milestone (Section 13). Stop after each milestone, summarize what was built, and wait for review.
- **Decided stack:** Use only the stack in Section 3. Ask before adding any other major dependency.
- **TypeScript:** Strict mode everywhere. Validate every API input with Zod.
- **Secrets:** Never hard-code keys, endpoints or passwords. Read them from environment variables. `.env` is git-ignored; maintain `.env.example` with placeholder values only.
- **Test data:** Use synthetic seed data only. No real employee data at any stage of development.
- **Quiz integrity:** Answer evaluation happens on the server. Never send which option is correct to the client until the server returns a REVEAL result.
- **Tests:** Write unit tests for the quiz engine, progress logic and role guards.
- **Avoid:** Refactoring unrelated code, adding features not in this spec, and placeholder "TODO" logic in completed milestones.

---

## 1. Product Summary

An avatar-led induction web application. New employees watch a sequence of AI avatars, each presenting one part of the company. Avatars pause to ask multiple-choice questions, give hints on wrong answers, and reveal the answer in an engaging way after a second wrong attempt. Transitions between avatars are cinematic. HR manages content and tracks completion through a custom dashboard.

### Goals

- Make new employees feel personally welcomed and guided.
- Replace passive reading with active participation.
- Confirm understanding through supportive, non-exam questions.
- Give HR a consistent, trackable, easy-to-update induction.

---

## 2. Scope

### Phase 1 (build now)

- Seven avatar-led modules with cinematic transitions
- Avatars that express emotion and motion per script segment
- Multiple-choice quiz engine with hint and reveal logic
- Progress tracking, resume and learner controls
- Digital acknowledgments for Policies and Compliance modules
- End-of-session completion screen with score summary and feedback
- Admin content management with review and approval workflow
- Avatar video generation pipeline (Azure AI Speech)
- AI authoring assistant for HR (Azure OpenAI)
- Custom HR dashboard

### Not in Phase 1

- Single sign-on (dev email-only login for now)
- Docker / containerized local setup
- Completion certificate
- Email/Teams invites and reminders
- HRMS/LMS integrations (users are added by CSV import or manually)
- "Ask the Avatar" free-text chat (Phase 2, see Section 14)
- Role-specific job training

---

## 3. Tech Stack

| Layer          | Technology                                                                     | Purpose                                                        |
| -------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| Frontend       | React + TypeScript (Vite), Tailwind CSS, React Router, TanStack Query, Zustand | Learner app, admin and HR dashboard                            |
| Transitions    | Framer Motion, Lottie (`lottie-react`)                                         | Cinematic transitions, quiz pop-ups, placeholder avatar motion |
| Audio          | Howler.js                                                                      | Background music, sound effects                                |
| Avatar + voice | Azure AI Speech: text-to-speech avatar + neural voices                         | Talking avatars with lip-sync, gestures and voice styles       |
| LLM            | Azure OpenAI via the `openai` npm package (`AzureOpenAI` client)               | AI authoring assistant; Phase 2 Q&A                            |
| Backend        | Node.js + TypeScript, NestJS                                                   | APIs, quiz engine, progress tracking                           |
| ORM            | Prisma                                                                         | Database access and migrations                                 |
| Database       | PostgreSQL (local install in development)                                      | All application data                                           |
| Vector search  | pgvector extension                                                             | Phase 2 "Ask the Avatar" retrieval (not enabled yet)           |
| Job queue      | pg-boss (runs on PostgreSQL)                                                   | Background avatar video generation                             |
| HR dashboard   | Recharts, TanStack Table, SheetJS                                              | Charts, data grids, Excel export                               |
| Validation     | Zod (shared package)                                                           | Request and form validation                                    |

Local development uses the machine's own PostgreSQL service on `127.0.0.1:5432`. No Docker.

---

## 4. Repository Structure

```
(repo root)
├── apps/
│   ├── web/                 # React + Vite (learner app, admin, HR dashboard)
│   └── api/                 # NestJS + Prisma
│       ├── prisma/
│       │   ├── schema.prisma
│       │   └── seed.ts          # synthetic users + progress
│       └── src/content/
│           ├── seed-content.ts     # default induction scripts, questions, avatars
│           └── default-content.ts  # builds it for the seed and "Reset to default"
├── packages/
│   └── shared/              # shared types and Zod schemas
├── assets/
│   ├── content/             # source notes the induction content is written from
│   └── characters/          # source renders of the 20 presenter characters (svg, png, gif)
├── docs/
│   └── SPEC.md              # this file
├── .claude/skills/          # Claude Code skills (toon-avatars makes new characters)
├── .env.example
├── CLAUDE.md
└── package.json             # npm workspaces
```

---

## 5. Pluggable Services (decide later, build interfaces now)

Build each behind an interface with a development implementation so work is not blocked.

| Service        | Interface                                    | Dev implementation                        | Production (to be decided)          |
| -------------- | -------------------------------------------- | ----------------------------------------- | ----------------------------------- |
| Authentication | `AuthProvider`                               | Seeded users, email-only login (dev only) | To be decided (SSO removed for now) |
| File storage   | `StorageService` (`put`, `getUrl`, `delete`) | Local filesystem, served by the API       | Cloud blob storage                  |
| Hosting        | n/a                                          | Local                                     | To be decided                       |
| Secrets        | Environment variables                        | `.env` (git-ignored)                      | Vault or platform secret store      |

Sessions use a signed JWT in an httpOnly, secure cookie.

### Roles

| Role             | Access                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------ |
| `LEARNER`        | Induction player only                                                                            |
| `ADMIN`          | Presenters, content and follow-up questions, review workflow, HR and staff accounts, all reports |
| `HR_ADMIN`       | Candidate invitations, HR dashboard and reports (no content editing)                             |
| `LEGAL_REVIEWER` | Review and approve Compliance and Policies content                                               |

---

## 6. Induction Content

| #   | Module                          | Presenter             | Topics                                                                                       | Acknowledgment |
| --- | ------------------------------- | --------------------- | -------------------------------------------------------------------------------------------- | -------------- |
| 1   | Company Introduction            | Company Avatar        | Who we are, what we do, company overview, milestones, achievements                           | No             |
| 2   | Founders' Introduction          | Founders' Avatars     | Founders' introduction, vision, founding journey, growth story, future goals                 | No             |
| 3   | Company Culture                 | Culture Avatar        | Values, behaviours, ways of working, collaboration, professional environment                 | No             |
| 4   | Company Policies                | Policies Avatar       | Leave, attendance and working hours, conduct, expectations, HR guidelines                    | Yes            |
| 5   | Compliance and Workplace Safety | Compliance Avatar     | POSH, information security, data protection and privacy, ethics, compliance responsibilities | Yes, per topic |
| 6   | Business Units                  | Business Units Avatar | Each business unit, services and operations, how teams work together, business structure     | No             |
| 7   | Induction Conclusion            | Closing Avatar        | Summary, key takeaways, congratulations, next steps, feedback                                | No             |

Target total duration: about 40-45 minutes.

**Personalization (Phase 1):** Show the employee's first name on screen. In Module 6, present the employee's own business unit first (business-unit steps use the topic `bu-<slug>`). Each unit's step is presented by the unit's representative, who introduces themselves and their unit's work.

**Source content:** `assets/content/` (`company.md`, `founders.md`, `culture.md`, `policies.md`, `compliance.md`).

---

## 7. Core Concept: Steps

Each module is an ordered list of **steps**. The player runs steps in sequence.

| Step type        | Behaviour                                                                                            |
| ---------------- | ---------------------------------------------------------------------------------------------------- |
| `VIDEO`          | Plays an avatar video clip.                                                                          |
| `QUESTION`       | Plays the avatar's "ask" clip, then shows the MCQ overlay and runs the quiz engine.                  |
| `TRANSITION`     | Plays the current avatar's handover clip, an animated transition, then the next avatar's entry clip. |
| `ACKNOWLEDGMENT` | Shows a modal with policy text and an "I have read and understood" checkbox. Required to continue.   |

Every step can set a background asset and a music track. A step may override the module's presenter (`Step.avatarId`), which is how the two founders share Module 2.

### 7.1 Avatar expression: emotions and motions

A step's script is stored as an ordered list of **segments**. Each segment is one spoken chunk with the emotion and the motion that go with it:

```json
{
  "text": "Hello, and a very warm welcome to LevelShift!",
  "emotion": "CHEERFUL",
  "gesture": "WAVE"
}
```

| Field     | Values                                                                                                                                                                              |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `emotion` | `NEUTRAL`, `FRIENDLY`, `CHEERFUL`, `EXCITED`, `PROUD`, `HOPEFUL`, `EMPATHETIC`, `SERIOUS`, `ENCOURAGING`                                                                            |
| `gesture` | `NONE`, `WAVE`, `NOD`, `THUMBS_UP`, `APPLAUD`, `OPEN_ARMS`, `POINT_LEFT`, `POINT_RIGHT`, `SHOW_FRONT`, `COUNT_ONE`, `COUNT_TWO`, `COUNT_THREE`, `THINK`, `HAND_ON_HEART`, `CAUTION` |

Rules:

- Emotion and gesture names are **abstract**. They are defined once in `packages/shared` and mirrored as Prisma enums.
- **Azure mode (M6):** the pipeline turns each segment into SSML. The emotion maps to a voice speaking style, and the gesture maps to an avatar gesture marker at the start of the segment. If the chosen avatar character or voice has no match, fall back to neutral / no gesture. Confirm the supported styles and gestures in Microsoft's current documentation before building the mapping.
- **Placeholder mode (M3):** the player animates the still avatar from the same data: a facial expression and stage tint per emotion, and a Framer Motion / Lottie motion per gesture, timed to the segment.
- Each avatar has a personality: `defaultEmotion`, `entryGesture`, `exitGesture` and `energy` (0.5 calm to 1.5 lively).
- Each step also has a dominant `emotion` used for the stage mood.
- Quiz feedback uses fixed defaults: praise = `EXCITED` + `THUMBS_UP`, hint = `ENCOURAGING` + `THINK`, reveal = `EMPATHETIC` + `SHOW_FRONT`. Praise clips can override these.
- The AI authoring assistant (M7) must output segments with an emotion and gesture for each.

---

## 8. Quiz Engine

### Question selection

- A `QUESTION` step points to a question pool (module + topic).
- The server picks one `PUBLISHED` question at random for each user and stores the choice, so a resumed session shows the same question.

### Answer logic (server-side)

| Attempt | Result  | Server returns                                           | Client behaviour                                                 |
| ------- | ------- | -------------------------------------------------------- | ---------------------------------------------------------------- |
| 1       | Correct | `CORRECT` + praise clip                                  | Play praise clip, continue                                       |
| 1       | Wrong   | `HINT` + hint clip + hint text                           | Play hint clip, grey out the chosen option, allow second attempt |
| 2       | Correct | `CORRECT` + praise clip                                  | Play praise clip, continue                                       |
| 2       | Wrong   | `REVEAL` + correct option id + reveal clip + explanation | Highlight correct answer, play reveal clip, continue             |

### Rules

- Maximum two attempts per question.
- Never blocks progress: the learner always continues after a REVEAL.
- Every attempt is stored.
- Praise clips are reusable: each avatar has 3-5 generic praise clips, chosen at random.
- Hint and reveal clips are specific to each question.

### Done when

- Unit tests cover all four rows of the answer logic, a third-attempt request (rejected), and a resumed session (same question returned).

---

## 9. Data Model

Source of truth: `apps/api/prisma/schema.prisma`.

| Entity             | Key fields                                                                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `User`             | id, email, firstName, lastName, department, location, businessUnitId, role, joiningDate, isActive                                                                  |
| `BusinessUnit`     | id, slug, name, description, order                                                                                                                                 |
| `Avatar`           | id, name, title, azureCharacter, azureStyle, voiceName, themeColor, personalityNotes, defaultEmotion, entryGesture, exitGesture, energy                            |
| `AvatarPraiseClip` | id, avatarId, text, emotion, gesture, mediaAssetId                                                                                                                 |
| `Module`           | id, order, slug, title, description, avatarId, requiresAcknowledgment, status, version                                                                             |
| `Step`             | id, moduleId, order, type, title, topic, avatarId (override), script, segments, emotion, ackText, mediaAssetId, questionPoolTopic, backgroundAssetId, musicAssetId |
| `Question`         | id, moduleId, topic, text, hint, explanation, askClipId, hintClipId, revealClipId, status, version                                                                 |
| `QuestionOption`   | id, questionId, text, isCorrect, order                                                                                                                             |
| `UserQuestion`     | userId, stepId, questionId (the question chosen for this user)                                                                                                     |
| `Attempt`          | id, userId, questionId, optionId, attemptNo, isCorrect, createdAt                                                                                                  |
| `Enrollment`       | id, userId, status, startedAt, completedAt, currentModuleId, currentStepId                                                                                         |
| `ModuleProgress`   | userId, moduleId, status, completedAt                                                                                                                              |
| `Acknowledgment`   | id, userId, moduleId, topic, contentVersion, acknowledgedAt                                                                                                        |
| `Feedback`         | id, userId, rating (1-5), comment, createdAt                                                                                                                       |
| `MediaAsset`       | id, kind, storageKey, mimeType, durationSec, captionsKey, sourceScriptHash, status                                                                                 |
| `AvatarJob`        | id, mediaAssetId, azureJobId, status, error, createdAt, updatedAt                                                                                                  |
| `ContentReview`    | id, entityType, entityId, version, status, reviewerId, comment, createdAt                                                                                          |
| `AuditLog`         | id, actorId, action, entityType, entityId, details, createdAt                                                                                                      |

### Enums

- `Role`: LEARNER, ADMIN, HR_ADMIN, LEGAL_REVIEWER
- `StepType`: VIDEO, QUESTION, TRANSITION, ACKNOWLEDGMENT
- `ContentStatus`: DRAFT, IN_REVIEW, APPROVED, PUBLISHED, ARCHIVED
- `EnrollmentStatus`: NOT_STARTED, IN_PROGRESS, COMPLETED
- `MediaKind`: AVATAR_VIDEO, BACKGROUND, MUSIC, SFX, LOTTIE
- `JobStatus`: QUEUED, RUNNING, SUCCEEDED, FAILED
- `Emotion`, `Gesture`: see Section 7.1

---

## 10. API (REST, prefix `/api/v1`)

### Auth

| Method | Path           | Role   | Purpose               |
| ------ | -------------- | ------ | --------------------- |
| POST   | `/auth/login`  | Public | Dev provider login    |
| POST   | `/auth/logout` | Any    | End session           |
| GET    | `/auth/me`     | Any    | Current user and role |

### Learner

| Method | Path                      | Purpose                                                           |
| ------ | ------------------------- | ----------------------------------------------------------------- |
| GET    | `/induction`              | Modules, order and the learner's progress                         |
| GET    | `/modules/:id/steps`      | Steps with media URLs, captions and segments (no correct answers) |
| POST   | `/progress`               | Mark a step complete; update current position                     |
| GET    | `/steps/:stepId/question` | The question chosen for this user (options without `isCorrect`)   |
| POST   | `/questions/:id/attempts` | Submit `{ optionId }`; returns CORRECT, HINT or REVEAL            |
| POST   | `/acknowledgments`        | Record `{ moduleId, topic }`                                      |
| POST   | `/feedback`               | Submit `{ rating, comment }`                                      |
| GET    | `/summary`                | Completion screen data: modules completed, first-attempt score    |

### Admin (`ADMIN`; review actions also `LEGAL_REVIEWER`)

| Method | Path                                                                                            | Purpose                                                              |
| ------ | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| CRUD   | `/admin/modules`, `/admin/steps`, `/admin/questions`, `/admin/avatars`, `/admin/business-units` | Content management                                                   |
| POST   | `/admin/content/:type/:id/submit`                                                               | DRAFT → IN_REVIEW                                                    |
| POST   | `/admin/content/:type/:id/approve`                                                              | IN_REVIEW → APPROVED (Policies and Compliance need `LEGAL_REVIEWER`) |
| POST   | `/admin/content/:type/:id/publish`                                                              | APPROVED → PUBLISHED                                                 |
| POST   | `/admin/ai/generate-script`                                                                     | Draft a step script (segments) from source text                      |
| POST   | `/admin/ai/generate-questions`                                                                  | Draft questions with options, hint and explanation                   |
| POST   | `/admin/media/avatar-jobs`                                                                      | Queue avatar video generation for a script                           |
| GET    | `/admin/media/avatar-jobs`                                                                      | Job status list                                                      |
| POST   | `/admin/media/upload`                                                                           | Upload backgrounds, music, sound effects, Lottie files               |
| POST   | `/admin/users/import`                                                                           | CSV import of new joiners                                            |
| CRUD   | `/admin/users`                                                                                  | Manage users and roles                                               |

### HR Dashboard (`HR_ADMIN`, `ADMIN`)

| Method | Path                         | Purpose                                                                             |
| ------ | ---------------------------- | ----------------------------------------------------------------------------------- |
| GET    | `/dashboard/summary`         | Totals by status, average first-attempt accuracy, average rating                    |
| GET    | `/dashboard/employees`       | Paged list with filters (department, location, business unit, joining date, status) |
| GET    | `/dashboard/quiz-analytics`  | Accuracy per module and most-missed questions                                       |
| GET    | `/dashboard/acknowledgments` | Who acknowledged what, and when                                                     |
| GET    | `/dashboard/feedback`        | Ratings and comments                                                                |

All admin and dashboard writes create an `AuditLog` entry.

Also available: `GET /health` (setup check: database status and content counts).

---

## 11. Azure Integrations

### 11.1 Avatar video pipeline (Azure AI Speech)

1. HR approves and publishes a script (step, question ask/hint/reveal, or praise line).
2. The API queues a pg-boss job with the script segments, avatar character, style and voice.
3. The worker builds SSML from the segments (voice style per emotion, gesture marker per gesture), submits an avatar **batch synthesis** request to Azure AI Speech and polls until complete.
4. The worker downloads the video, saves it through `StorageService`, and updates `MediaAsset` and `AvatarJob`.
5. Captions: generate a WebVTT file using Azure's sentence-boundary or subtitle output. Confirm the current option in Microsoft's documentation.
6. Store `sourceScriptHash` (hash of the segments, including emotion and gesture) so unchanged scripts are not regenerated.

Notes:

- Use the current API version from Microsoft's documentation for avatar batch synthesis.
- Prebuilt avatars are used until custom avatars are approved. Custom avatars and custom voices (e.g., founders) are Limited Access and need Microsoft approval plus recorded consent.
- **Placeholder mode:** If `AVATAR_MODE=placeholder`, generate a still image with neural TTS audio instead, so frontend work is never blocked. The player animates the still from the segment emotions and gestures.

### 11.2 AI authoring assistant (Azure OpenAI)

- Use the `AzureOpenAI` client from the `openai` npm package with a deployment name from env.
- The key stays on the server. Never expose it to the browser (no `VITE_` prefix).
- Inputs: source text pasted by HR, module, topic, number of items.
- Use structured JSON output with a schema. Validate the response with Zod before saving.
- Script output: segments, each with text, emotion and gesture.
- Question output per item: text, four options, one correct, hint, explanation written as an engaging story or fun fact.
- Everything AI-generated is saved as `DRAFT` and must go through review before publishing.
- The LLM is never used to grade answers.

---

## 12. Frontend

### Learner routes

| Route            | Screen                                                                |
| ---------------- | --------------------------------------------------------------------- |
| `/login`         | Staff sign-in (Admin, HR, Legal)                                      |
| `/candidate`     | Candidate sign-in                                                     |
| `/invite/:token` | Candidate invitation landing page                                     |
| `/`              | Welcome: greeting by first name, module overview, start/resume button |
| `/induction`     | Player                                                                |
| `/complete`      | Completion: summary, key takeaways, next steps, feedback form         |
| `/policy-chat`   | Policy chatbot: questions answered from published induction content   |

### Player requirements

- **Layout:** Full-width avatar video stage; themed background per module; progress bar showing modules completed and remaining.
- **Controls:** Play/pause, replay current step, volume/mute, captions on/off.
- **Expression:** In placeholder mode, the avatar shows the current segment's emotion and plays its gesture.
- **MCQ overlay:** Animated pop-up over the video with four options; disables the greyed-out option after a HINT; highlights the correct option on REVEAL.
- **Transitions:** Handover clip → Framer Motion transition (zoom/wipe) → background cross-fade → next avatar entry clip. Music cross-fades with Howler.js; sound effects on transitions and answers.
- **Navigation:** Modules unlock in order on first viewing; any completed module can be replayed.
- **Resume:** Reloading the page returns to the current step.
- **Accessibility:** Keyboard-operable controls and options; captions; readable contrast; respect reduced-motion preferences.
- **Performance:** Preload the next step's media while the current one plays.

### Admin and HR routes

| Route                    | Screen                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `/admin/dashboard`       | Summary cards and charts                                                                                      |
| `/admin/employees`       | Employee table with filters and Excel export                                                                  |
| `/admin/quiz-analytics`  | Accuracy per module; most-missed questions                                                                    |
| `/admin/acknowledgments` | Acknowledgment records with Excel export                                                                      |
| `/admin/feedback`        | Ratings and comments                                                                                          |
| `/admin/content`         | Modules, steps (segment editor with emotion and gesture), questions, avatars, business units; review workflow |
| `/admin/ai-assistant`    | Generate draft scripts and questions                                                                          |
| `/admin/media`           | Uploads and avatar job status                                                                                 |
| `/admin/users`           | Users, roles and CSV import                                                                                   |

PDF export of dashboard pages uses a print stylesheet (`window.print()`); no PDF library.

---

## 13. Milestones

| #   | Milestone                                                                                                                                                                        | Done when                                                                                                   | Status                                                               |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| M0  | **Setup:** npm workspaces, Vite + NestJS apps, shared package, ESLint/Prettier, local PostgreSQL, Prisma schema, seed (7 modules, avatars, sample questions, 30 synthetic users) | `npm run dev` starts both apps; seed runs cleanly                                                           | Done 25 Nov 2026                                                     |
| M1  | **Auth and roles:** `AuthProvider` interface, dev provider, JWT cookie, role guards                                                                                              | Each role can only reach its own routes; guard tests pass                                                   | Done 25 Nov 2026                                                     |
| M2  | **Content management:** CRUD for modules, steps, questions, avatars, business units; review workflow; audit log                                                                  | HR can build a module end to end; Policies/Compliance need Legal approval to publish                        | Done 25 Nov 2026                                                     |
| M3  | **Player:** step sequencer, video playback with placeholder media, avatar emotions and gestures, progress bar, controls, captions, resume, transitions, music                    | A learner can play all 7 modules with placeholder media and resume after reload                             | Done 25 Nov 2026                                                     |
| M4  | **Quiz engine:** question selection, server-side evaluation, overlay UI, praise/hint/reveal clips                                                                                | All quiz tests in Section 8 pass; flow works in the player                                                  | Done 25 Nov 2026                                                     |
| M5  | **Acknowledgments, completion and feedback**                                                                                                                                     | Policies and Compliance cannot be completed without acknowledgment; completion screen shows correct score   | Done 25 Nov 2026                                                     |
| M6  | **Avatar pipeline:** `StorageService`, pg-boss worker, Azure avatar batch synthesis with emotion and gesture mapping, captions, placeholder mode                                 | Publishing a script produces a playable avatar video with captions; failures show in job status             | Replaced by built-in presenters and browser speech (see change note) |
| M7  | **AI authoring assistant:** script and question generation with schema validation                                                                                                | Generated questions save as DRAFT and pass Zod validation; invalid AI output is rejected with a clear error | Done 25 Nov 2026                                                     |
| M8  | **HR dashboard:** summary, employees, quiz analytics, acknowledgments, feedback, Excel export                                                                                    | Numbers match seed data; filters and exports work                                                           | Done 25 Nov 2026                                                     |
| M9  | **Hardening:** test coverage on core logic, accessibility pass, performance (media preloading), security review                                                                  | No secrets in repository; all tests pass; keyboard-only run-through of the player works                     | Done 25 Nov 2026                                                     |

### Agent milestones (blueprint, v1.7)

| #   | Milestone                                                                                                                                                                                                                                                                                                            | Done when                                                                                                          | Status           |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------- |
| A1  | **Orchestrator and SP1:** kill switches, rate breaker, STS telemetry, learner context, eligibility, module selection, topic routing with unit representatives                                                                                                                                                        | Invite creates a learner context; replay is idempotent; kill switch and breaker block and are recorded; tests pass | Done 27 Nov 2026 |
| A2  | **SP2 Experience agent:** multi-presenter conversational scripts (speaker per segment, action tags), AI journey drafting with injection guard and tool policy, validation suite (confidentiality, evidence placeholders, checkpoint schema, referential integrity), remediation package, Tier-2 Policy & Safety gate | Generated drafts fail validation with a clear remediation list; nothing reaches review without human approval      | Done 27 Nov 2026 |
| A3  | **SP3 Governance agent:** policy checks, risk classification (low/medium/high), independent verifier for high risk, approved / approved with remediation / rejected, immutable version registry with manifest hash, publish event                                                                                    | Publishing writes a hashed manifest; a high-risk module needs a second approver                                    | Done 27 Nov 2026 |
| A4  | **SP4 Session agent:** play from progression state, route each topic to its representative, play only approved versions, capture transcript, expression evidence and checkpoint results, deterministic next step                                                                                                     | A session produces an evidence package tied to the published manifest                                              | Done 27 Nov 2026 |
| A5  | **SP5 Finalize agent:** completion from the terminal checkpoint, idempotent eligibility lock, evidence integrity (valid / invalid / incomplete), evidence pointers (no certificate, v1.19), anomaly escalation, handover or exception event, drop-off and latency signals                                         | A valid run issues one certificate; invalid evidence raises an exception instead                                   | Done 27 Nov 2026 |

---

## 14. Phase 2 (do not build yet)

- **Ask the Avatar:** Free-text questions answered from approved content. Retrieval with pgvector embeddings (Azure OpenAI embeddings model), answer by Azure OpenAI, spoken by a real-time Azure avatar over WebRTC.
- Single sign-on
- Completion certificate
- Email/Teams invites and reminders
- HRMS/LMS integration
- Multi-language content

---

## 15. Environment Variables (`.env.example`)

```
# Database (local PostgreSQL, no Docker). Must use the postgresql:// scheme.
DATABASE_URL=postgresql://user:password@127.0.0.1:5432/LevelShift_Induction

# Auth (dev email-only login; SSO removed for now)
AUTH_PROVIDER=dev
JWT_SECRET=change-me

# Storage
STORAGE_DRIVER=local
STORAGE_LOCAL_PATH=./storage

# Azure OpenAI (server-side only - do NOT prefix with VITE_)
AZURE_OPENAI_ENDPOINT=
AZURE_OPENAI_API_KEY=
AZURE_OPENAI_DEPLOYMENT=
AZURE_OPENAI_API_VERSION=

# Azure AI Speech
AZURE_SPEECH_KEY=
AZURE_SPEECH_REGION=
AVATAR_MODE=placeholder   # placeholder | azure

# App
APP_URL=http://localhost:5173
API_URL=http://localhost:3000
API_PORT=3000
```

---

## 16. Open Decisions

| #   | Decision                                                                    | Owner |
| --- | --------------------------------------------------------------------------- | ----- |
| 1   | Production hosting                                                          | TBD   |
| 2   | Production file storage for videos                                          | TBD   |
| 3   | Production authentication (SSO removed for now)                             | TBD   |
| 4   | Prebuilt vs. custom avatars (founders' consent)                             | TBD   |
| 5   | Final duration per module                                                   | TBD   |
| 6   | Whether Compliance needs a minimum score                                    | TBD   |
| 7   | Official business unit list for Module 6 (seed uses a draft list)           | TBD   |
| 8   | Founders' sign-off on the first-person scripts spoken by their avatars      | TBD   |
| 9   | Official mission, vision, values and founding story (source notes disagree) | TBD   |
