# Requirements Document

## Introduction

Séance starts from what a model actually said. This feature lets a user import a chat history, keep only the replies of the model they want to bring back, and scrub personal data on their own device before anything leaves the browser. The result is a clean, private corpus of the "dead" model's replies that later features (behaviour extraction, porting, fidelity proof) build on.

## Requirements

### Requirement 1: Import a chat history

**User Story:** As a user whose favourite model was retired, I want to upload my chat export, so that Séance can learn how that model behaved.

#### Acceptance Criteria

1. WHEN the user selects a ChatGPT data export file (conversations.json) THEN the system SHALL parse every conversation and every message in it.
2. WHEN the user selects a generic JSON array of conversations, each with messages that have role and content fields, THEN the system SHALL parse it into conversations.
3. WHEN the user selects a CSV file with conversation_id, role, content and optional model columns THEN the system SHALL parse it into conversations.
4. IF the file cannot be parsed as any supported format THEN the system SHALL show which formats are expected and SHALL NOT store or upload anything.
5. WHEN a file is larger than 50 MB THEN the system SHALL refuse it with a clear message.
6. WHEN parsing finishes THEN the system SHALL keep the original message order within each conversation.

### Requirement 2: Choose the model to bring back

**User Story:** As a user, I want to keep only the replies of one model, so that the persona is not mixed with other models.

#### Acceptance Criteria

1. WHEN parsing finishes THEN the system SHALL list every model found in assistant messages with its reply count.
2. WHEN the user chooses a model THEN the system SHALL keep only assistant messages produced by that model.
3. IF assistant messages carry no model information THEN the system SHALL group them as "unknown model".
4. THE system SHALL keep the user message that precedes each kept assistant reply as its context.

### Requirement 3: Scrub personal data on the device

**User Story:** As a privacy-conscious user, I want personal data removed before anything is sent, so that I can trust Séance with real conversations.

#### Acceptance Criteria

1. WHEN a message is prepared THEN the system SHALL replace email addresses, phone numbers, payment card numbers, IP addresses and URLs with typed placeholders such as [EMAIL] and [PHONE].
2. WHEN a message contains a name from the user's private name list THEN the system SHALL replace it with [NAME].
3. THE system SHALL perform all scrubbing in the browser and SHALL NOT send unscrubbed text to any server.
4. WHEN scrubbing is applied twice to the same text THEN the result SHALL equal the result of applying it once.
5. THE system SHALL NOT change text that contains no personal data.
6. WHEN scrubbing finishes THEN the system SHALL count the replaced items by type.

### Requirement 4: Show a summary

**User Story:** As a user, I want to see what was imported and removed, so that I know the corpus is right before continuing.

#### Acceptance Criteria

1. WHEN import and scrubbing finish THEN the system SHALL show the number of conversations, replies kept and scrubbed items by type.
2. WHEN the user opens the sample view THEN the system SHALL show five scrubbed replies with their context.
3. WHEN fewer than 20 replies are kept THEN the system SHALL warn that the recovered persona may be weak.
