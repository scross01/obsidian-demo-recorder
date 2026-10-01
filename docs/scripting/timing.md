# Timing & Transitions

Controlling timing is essential for producing natural-looking demo videos.

## Action delays

### Type delay

The `delay` parameter on `type` actions controls per-character typing speed:

```typescript
{ type: 'type', text: 'Hello world', delay: 40 }  // 40ms per character
```

| Delay | Feel |
|-------|------|
| `10ms` | Very fast (robotic) |
| `30ms` | Fast but readable |
| `50ms` | Natural (default) |
| `80ms` | Slow and deliberate |

### Wait actions

Insert explicit pauses between actions:

```typescript
{ type: 'wait', ms: 500 }   // half second
{ type: 'wait', ms: 1000 }  // one second
```

Use waits to:
- Let animations complete
- Give the viewer time to read text
- Space out rapid actions

## Scene duration

Each scene can specify a `duration` in seconds — extra time after all actions complete:

```typescript
{
  id: 'result',
  name: 'Show result',
  duration: 2,  // extra 2 seconds after actions
  actions: [
    { type: 'type', text: 'TODO Final result', delay: 40 },
  ],
}
```

The total scene time = sum of action durations + `duration` + inter-scene pause.

## Inter-scene pause

A 1-second pause separates scenes. This creates a natural rhythm and gives the viewer a moment to process what happened.

Global pacing is configurable from the CLI: `--action-delay <ms>` (default 300) adds a pause after each action and `--scene-delay <ms>` (default 1000) after each scene.

## Frame timing

The recording pipeline ensures correct timing:

1. CDP sends frames reactively (on page changes)
2. During static periods, CDP sends fewer frames
3. **Frame duplication** fills the gaps — the last frame is repeated to maintain the target FPS
4. ffmpeg receives a steady stream of frames at the correct rate

This means a 3-second title card produces exactly 90 frames at 30fps = 3 seconds of video. No timing drift.

## Transitions

Mark scene transitions with the `transition` action:

```typescript
{ type: 'transition', style: 'fade', duration: 1 }
```

Currently informational — the runner pauses for `duration` seconds. Future versions will generate actual fade/dissolve transitions via ffmpeg.

## Timing examples

### Fast-paced demo (GIF)

```typescript
{
  fps: 15,
  scenes: [{
    id: 'quick',
    actions: [
      { type: 'type', text: 'TODO Task', delay: 20 },
      { type: 'wait', ms: 200 },
    ],
  }],
}
```

### Tutorial with reading time

```typescript
{
  fps: 30,
  scenes: [
    {
      id: 'step1',
      name: 'Step 1: Install the plugin',
      duration: 3,  // extra time to read
      actions: [
        { type: 'overlay-show', text: 'Step 1', duration: 2000 },
        { type: 'type', text: 'TODO Install plugin', delay: 40 },
      ],
    },
    {
      id: 'step2',
      name: 'Step 2: Configure settings',
      duration: 3,
      actions: [
        { type: 'overlay-show', text: 'Step 2', duration: 2000 },
        { type: 'command', id: 'my-plugin:open-settings' },
        { type: 'wait', ms: 1500 },
      ],
    },
  ],
}
```
