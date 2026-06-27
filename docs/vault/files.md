# Files & Content

Define files to create in the vault. Each file has a path and content.

## Vault config

```yaml
files:
  - path: Notes/Meeting.md
    content: |
      # Meeting Notes

      ## Attendees
      - Alice
      - Bob

      ## Agenda
      TODO Prepare slides
      TODO Book room

  - path: Projects/Q3.md
    content: "# Q3 Goals

TODO Finalize roadmap
DOING Write proposal"

  - path: Inbox.md
    content: ""
```

## Script setup

```typescript
setup: {
  vault: {
    files: [
      {
        path: 'Notes/Meeting.md',
        content: '# Meeting Notes

TODO Prepare slides',
      },
      {
        path: 'Projects/Q3.md',
        content: '# Q3 Goals

TODO Finalize roadmap',
      },
    ],
  },
},
```

## Path conventions

- Paths are **relative to the vault root**
- Use `/` as separator: `Notes/Meeting.md`
- Directories are created automatically
- File extension `.md` is required

## Content format

Content is a raw string. Use YAML `|` (literal block) for multi-line content:

```yaml
content: |
  # Title

  First paragraph.

  TODO Task item
  DOING Another task
```

Or use `
` for newlines in inline strings:

```typescript
content: '# Title

TODO Task item
DOING Another task'
```

## Empty files

Create an empty file (useful for Obsidian to recognise it):

```yaml
- path: Empty Note.md
  content: ""
```

## Pre-populated vaults

For complex demos, pre-populate the vault with realistic content:

```yaml
files:
  - path: Daily Notes/2024-01-15.md
    content: |
      # 2024-01-15

      ## Tasks
      TODO Write blog post about plugins
      DOING Review PR #42
      DONE Merge feature branch

      ## Notes
      Meeting with team went well. Decided to ship v2.0 next week.

  - path: Projects/Website Redesign.md
    content: |
      # Website Redesign

      ## Status: Active

      TODO Finalize color palette
      TODO Update navigation
      DOING Implement responsive header
      DONE Create wireframes

  - path: Templates/Daily Note.md
    content: |
      # {{date}}

      ## Tasks

      ## Notes
```
