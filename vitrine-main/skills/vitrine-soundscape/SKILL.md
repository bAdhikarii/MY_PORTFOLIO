---
name: vitrine-soundscape
description: 'Design and debug spatial Web Audio for browser 3D. Use for responsive ambience, impact and travel sounds, synthesis or recording, moving listeners, propagation, playback controls, offline synchronization and mix verification.'
---

# Sound grounded in the scene

Follow a sound from excitation through a vibrating body and its surroundings to a listener.
Compare a recording at a similar distance and orientation. A small resonant detail can give
a mechanism weight. A quiet background can make the contact easier to hear.

## Motion and contact

- Use actual motion after collision, constraint solving and animation. For rolling or walking,
  accumulate travel relative to the support during contact. A blocked command can still run
  a motor while producing no new footfalls. A conveyor can move the listener without a step.
  If a rig supplies precise contacts, check them against the visible foot and surface.
- Distinguish impact, loaded sliding and release. A resolved impulse can drive an onset.
  Slip speed and load can drive friction continuously. The resonating body can keep ringing
  after release. Give particles, audio and camera feedback access to the same event ID, time,
  position, material and strength. Choose the perceptible layers for this subject.
- Correlate continuous motion at relevant scales. For wind, separate the broad pressure bed
  from local excitations at edges and openings. Condition both on the same airflow, with
  appropriate delays and bandwidth. Listen for a loop period and unrelated modulation.

Compare identical movement commands on a clear path and against a wall. At the stop,
footfalls and any step-driven camera motion should cease together. Then open a passage to a
stationary source and listen for a change in arrival direction without moving the source.

## Propagation and perspective

A nearby source behind a wall can sound more distant than one across an opening. Follow the
direct path, transmitted energy and reflected paths separately. With a portal approximation,
sum listener-to-opening and opening-to-source distances along reachable paths, localize the
arrival toward the visible opening and attenuate or filter by obstruction. Blend competing
arrivals smoothly as visibility changes. A single ray may switch abruptly at an edge.
For propagation in air near room temperature, `pathLength / 343` seconds is a starting delay
in metres. Avoid duplicating a delay already in a recording or impulse response.

Hold the source fixed and cross a boundary in both directions. Check apparent direction,
direct-to-reverberant balance, high-frequency loss and continuity of the tail. A listener
cut can change the received signal without retriggering the source. Check the mix from the
actual camera or listener position, at rest and during the loudest interaction.

## Playback and delivery

Choose recording, physical synthesis, procedural layers or a hybrid by the audible result.
Match the project's sound preference and controls. Browser activation and audio state are
distinct. Request resume in an eligible gesture where necessary. Confirm actual playback,
respect mute before unlock, and avoid duplicate starts after interruption. Route sources
through common mute and output protection. Check fades, short attacks and re-entry. Limit
or smooth continuous updates according to motion and observed scheduling cost.

Map simulation time to the audio clock at a known pair of times. Re-anchor on pause, seek,
rate change or resume. Ignore stale delayed events after a reset. For capture, use the same
event sequence and account for propagation, graph latency, reverb tails and encoder delay.
Compare a known impact frame with the decoded transient. Measure final loudness and true peak
against the delivery requirement. Stop owned sources, timers, streams and listeners on
teardown and release the context only if owned.

- [Acoustic synthesis](references/acoustic-synthesis.md) includes buffers, filters, modal
  synthesis, spatial routing, a controller and offline audio examples.
- [Web Audio profile](references/web-audio-profile.md) gives an example bus, envelopes,
  trim, spatial settings and verification commands. Adapt to the installed tools and
  target playback conditions.
- For an audio-driven visual use `vitrine-threejs-webgpu`. For synchronized delivery
  use `vitrine-visual-qa`.
