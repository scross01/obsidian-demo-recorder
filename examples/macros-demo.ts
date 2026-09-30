import { defineScript, macros } from 'obsidian-demo-recorder';

const typeTask = (text: string) => [
  { type: 'type' as const, text: `TODO ${text}`, delay: 30 },
  { type: 'press' as const, key: 'Enter' },
];

const openNote = (name: string) => [
  { type: 'open-file' as const, name },
  { type: 'wait' as const, ms: 500 },
  { type: 'focus-editor' as const },
];

export default defineScript({
  id: 'macros-demo',
  title: 'Macros Demo',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  titleCard: { text: 'Macros Demo', subtitle: 'Reusable action sequences', duration: 3 },
  macros: { typeTask, openNote },
  scenes: [
    {
      id: 'create-tasks',
      name: 'Create tasks using macros',
      actions: [
        ...openNote('Untitled'),
        ...macros(typeTask, 'Buy groceries'),
        ...macros(typeTask, 'Write report'),
        ...macros(typeTask, 'Review PR'),
        { type: 'wait', ms: 1000 },
      ],
    },
  ],
  endCard: { text: 'Macros Demo', subtitle: 'Built with obsidian-demo-recorder', duration: 3 },
});
