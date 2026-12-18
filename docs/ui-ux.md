# Task manager · Mobile interaction design

Phase 5 · Selected design: TaskWise · [Requirements](requirements.md) · [Architecture](architecture.md) · [Extraction contract](ai-extraction.md)

## TaskWise on Android

| Sign in | My tasks | Extract tasks |
| --- | --- | --- |
| ![TaskWise sign-in screen](images/android-sign-in.png) | ![TaskWise dashboard](images/android-dashboard.png) | ![TaskWise notes entry](images/android-taskwise-notes.png) |

## Live Gemini walkthrough

The Android emulator ran the assignment example on Thursday, December 17. Both “tomorrow” and “Friday” meant December 18. The user edited the report title and excluded the meeting before saving.

| Original note | Live suggestions | Edited selection |
| --- | --- | --- |
| ![Assignment paragraph](images/android-liveinput.png) | ![Three Gemini suggestions](images/android-walkreview.png) | ![Q4 report and bug selected](images/android-walkselected.png) |

| After confirmation | After a full restart |
| --- | --- |
| ![Two saved tasks](images/android-walksaved.png) | ![Same two pending tasks after restart](images/android-walkrestart.png) |

Some earlier Android test captures below show the original working name.

## Android layout checks · Step 7

The dashboard keeps the TaskWise illustration and both creation actions. On short screens or with enlarged text, the header scrolls with the tasks. The artwork disappears when it would crowd the heading. The keyboard screenshot shows an empty title, so Save is disabled.

| Standard light theme | Dark theme at 200% after scrolling | Editor with keyboard |
| --- | --- | --- |
| [![Dashboard with both creation actions](images/android-dashboard.png)](images/android-dashboard.png) | [![Large text and completed task](images/android-large-text.png)](images/android-large-text.png) | [![Description above the keyboard](images/android-keyboard.png)](images/android-keyboard.png) |

## Android extraction walkthrough · Step 5

These screenshots use simulated suggestions and real local Supabase storage. The emulator date was Thursday, December 17, so both “tomorrow” and “Friday” fell on December 18. The report title was edited after the middle screenshot. The meeting was excluded.

| Enter notes | Select suggestions | Confirmed tasks |
| --- | --- | --- |
| [![Note and Gemini disclosure](images/android-input.png)](images/android-input.png) | [![Two selected tasks](images/android-review.png)](images/android-review.png) | [![Two saved tasks including the edited report](images/android-saved.png)](images/android-saved.png) |

## Android implementation · Step 3

These are emulator captures with temporary sample tasks. Open a screenshot for full size.

| Task list | Edit task |
| --- | --- |
| [![Android dashboard with three pending tasks and one completed task](images/android-tasks.png)](images/android-tasks.png) | [![Android editor showing priority and a clearable deadline](images/android-editor.png)](images/android-editor.png) |

## Three dashboard designs

The same four tasks appear in each design. Select a screenshot to see it at full size.

| TaskWise · Status | Daybook · Deadline | Focus · Priority |
| --- | --- | --- |
| [![TaskWise with status filters and a completed section](images/taskwise.png)](images/taskwise.png) | [![Daybook groups tasks under Today and Tomorrow](images/daybook.png)](images/daybook.png) | [![Focus highlights the highest-priority task above the queue](images/focus.png)](images/focus.png) |

| Working name | Organizing principle | Trade-off |
| --- | --- | --- |
| TaskWise | Pending and completed lists, status filters and two persistent creation actions | Easy to scan across deadlines. Dates are secondary to titles. |
| Daybook | Group by deadline, with undated items in a separate section | Useful for scheduling. Undated items can be pushed below the fold. |
| Focus | Feature the highest-priority open item above a queue | Makes the next action prominent. Leaves less room to compare several tasks. |

**TaskWise is the selected design.** Both manual entry and extraction are visible on the first screen. Undated tasks have equal standing. Use a single design in the app. Daybook and Focus are retained for comparison only.

## TaskWise screen walkthrough

These screenshots use a simulated account and the sample note from the assignment. The example date is Wednesday, December 16, 2026.

### From notes to a saved list

| 1. Enter notes | 2. Review suggestions | 3. Edit a suggestion |
| --- | --- | --- |
| [![The assignment paragraph in the notes field](images/notes.png)](images/notes.png) | [![Two of three tasks selected, with the meeting excluded](images/review.png)](images/review.png) | [![Report title edited to specify Q4 before saving](images/edit.png)](images/edit.png) |
| Submit the sample paragraph. | Deselect the meeting and open the report. | Add Q4 to the title and apply the change. |

### Saved result and other entry points

| Saved list | Manual creation | Sign-in |
| --- | --- | --- |
| [![The edited report and authentication bug appear in My tasks](images/saved.png)](images/saved.png) | [![Blank task form with medium priority and no deadline](images/new.png)](images/new.png) | [![Demo email and password sign-in with a registration option](images/sign-in.png)](images/sign-in.png) |
| Save both selected tasks. The meeting stays out of the list. | Add a task directly without sending notes to Gemini. | The preview uses a demo account. The app will use Supabase Auth. |

## Visual language

Use a small sunrise and sprout motif on the list header. Hide decorative artwork from screen readers and reduce it before wrapping titles at large text sizes. Use the system font, a 30–32 pt semibold heading, 16 pt form and row text, and 13–14 pt supporting labels. Use native font scaling. Start with 20 pt screen gutters, 10 pt row padding, 15 pt button corners and a 49 pt primary action. Keep bottom actions above the safe area and keyboard.

| Role | Light | Dark |
| --- | --- | --- |
| Canvas | #FCFCF8 | #18241F |
| Text | #182F28 | #EEF5EB |
| Supporting text | #52675F | #B2C5BB |
| Primary action | #12604C | #94E0BD |
| On primary | #FFFFFF | #10271C |
| Secondary action surface | #E2F1E7 | #254636 |
| Alert or high priority | #AC4025 | #FFA58D |

Show priority in words. Use a check and strikethrough for completion. In review, use square selection controls labeled “Include” to distinguish selection from completion. Give each action a separate accessible target of at least 44 pt on iOS or 48 dp on Android. Announce changes to selection count, errors and save results. Verify contrast, text scaling and screen-reader order on device.

## Screen behavior

1. **Launch and access.** Keep private content hidden while restoring the session. Offer email and password sign-in, registration and a confirmation-required message. A failed sign-in retains the email. The header includes a sign-out button. Clear the private navigation stack and drafts on sign-out.
2. **My tasks.** Show local date, pending and completed counts and All, Pending and Done filters. In All, put open items first, newest first within each group. Use the same ordering across pages. Calculate totals from both complete status groups. The leading circle toggles completion. The title opens the editor. Show Today, Tomorrow or a short date, including the year outside the current year. Mark overdue open items in words. Keep Add task and Extract with AI visible while scrolling.
3. **Editor.** Use one form for a new task, a saved task and a suggestion. Show title, description, priority and a clearable native date picker. Default to medium with no deadline. Block blank titles and explain why. Save task writes a manual task. Apply changes updates only a review draft. Existing tasks support deletion with a confirmation that names the task. Cancel keeps the original.
4. **Extract tasks.** Show a multiline field, a 5,000-character counter, a sample-note action and a short disclosure that Gemini processes submitted text. Prevent accidental replacement of existing notes. Disable extraction for empty or excessive input. While waiting, show “Extracting…” and allow cancellation. Ignore a late result after navigation.
5. **Review tasks.** Show the selected count and expandable original note. Start with all suggestions selected. Tap a title to edit, then return to the same scroll position. Disable save with no selection or invalid selected rows. Label the action with the count, such as “Save 2 tasks”. Back discards suggestions and restores the input. Confirm once, return to All and announce the saved count. No automatic save on extraction or edit.
6. **Recovery.** Preserve local work during retryable failures. On an uncertain save, freeze the submission and follow the [reconciliation rules](database.md). After a confirmed save retry only the list read.

## State copy and actions

| Situation | Message | Available action |
| --- | --- | --- |
| Initial load | Loading tasks… | Keep creation controls accessible after session restoration |
| First use | Your list is empty. | Add task or extract from notes |
| Empty filter | No completed tasks yet. | Show all |
| Failed list request | Couldn’t load your tasks. | Retry, keep previously loaded rows |
| Empty extraction | No tasks found. Try adding an action like “Call Sam.” | Edit notes |
| Unusable AI output | We couldn’t read the suggestions. Your notes are still here. | Retry or add manually |
| Provider timeout | Extraction took too long. | Retry or add manually |
| Rate limit | Please wait before trying again. | Show the server-provided wait when available |
| Confirmed write failure | Couldn’t save your changes. | Keep edits and retry |
| Unknown write outcome | Checking whether your tasks were saved… | Check again when connected |
| Save succeeded, refresh failed | Saved. Couldn’t refresh the list. | Refresh list only |

## Walkthrough for review

Use December 16, 2026 as the sample date. Open Extract with AI, submit the supplied example and check the three dates and priorities. Rename the report task, deselect the meeting and save two tasks. Verify the meeting is absent. Complete the report, filter to Done and reopen it. Repeat extraction and cancel to verify that the list does not change.

The design preview simulates the sample response and a demo account in memory. It uses the fixed sample date. Production authentication, general text extraction, persistent storage, network failures, native accessibility and keyboard behavior require implementation and device tests.
