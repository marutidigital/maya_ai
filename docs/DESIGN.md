# MAYA interface

Home centers the voice orb, greeting and conversation input. On a phone, Home, Inbox, MAYA, Follow-ups, Business and Profile use bottom navigation. The desktop sidebar provides the same destinations. Business contains the lead pipeline, tasks, campaign view and workspace overview. Customer accounts see the assistant and their profile.

The orb breathes at rest. Its surface and rings rotate while Maya listens, thinks, searches or replies. A short glow marks a completed text reply. Two blue gradient waves sit behind the mobile navigation buttons and rise during activity. Microphone and playback samples drive the orb glow, footer waves and waveform. Browser speech synthesis uses the speaking animation. OS reduced-motion settings show state changes with color and static effects.

The UI uses React, Tailwind CSS, Motion and Web Audio. Vite builds it into `dist/`. The Node server continues to handle sign-in, MariaDB data and provider requests. The offline service worker caches the built UI and visual assets. Live requests still need a network connection.

## Orb artwork

The bundled [orb texture](../public/maya-orb.webp) was created with the built-in image generator and encoded as WebP for the app.

> Create one original square texture for a premium futuristic AI assistant's glowing energy orb, an asset used inside a black mobile interface. Center a single perfectly round three-dimensional sphere of midnight cobalt with delicate luminous filaments of cold electric blue and ice-blue flowing over its surface like long-exposure magnetic field lines. Intricate thin bands and ribbons arc diagonally around a deep, dark, quiet core, with the brightest light along the lower-right and left limb. The orb occupies about 76% of the image width, with every edge and glow comfortably inside the image. Outside the sphere use a perfectly pure black background that fades entirely to black well before the image boundary. Organic luminous plasma and fine directional hairlike strands, sophisticated cinematic lighting, excellent blacks, precise filaments and restrained bloom. Palette exclusively black, dark navy, cobalt blue, electric blue and pale icy blue. No cyan-green, magenta, orange, purple, gradients outside the dark halo, stars, scattered particles, starscape, wireframe grid, orbit rings outside the sphere, symbols, typography, text, letters, logo, UI, icons, watermarks or any other objects. Front-facing central object, no ground plane.
