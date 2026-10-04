# Files & Content

Define files to create in the vault. Each file has a path and content.

## Vault config

```yaml
files:
  - path: Notes/Meeting.md
    content: |
      ## Attendees
      - Alice
      - Bob

      ## Agenda
      TODO Prepare slides
      TODO Book room

  - path: Projects/Q3.md
    content: "TODO Finalize roadmap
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
        content: 'TODO Prepare slides',
      },
      {
        path: 'Projects/Q3.md',
        content: 'TODO Finalize roadmap',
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
  First paragraph.

  ## Section

  TODO Task item
  DOING Another task
```

Or use `
` for newlines in inline strings:

```typescript
content: 'First paragraph.

## Section

TODO Task item
DOING Another task'
```

::: tip No H1s in note content
Obsidian shows the file name as the note's H1, so a `# Heading` inside the file
duplicates it. Start seeded or typed content with body text, and reach for `##`
when the note is sectioned — the same rule applies to `type` actions.
:::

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
