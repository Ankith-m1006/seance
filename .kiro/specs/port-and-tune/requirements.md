# Requirements Document

## Introduction

With the persona written as rules, Séance brings the voice back on a model that is still available. It replays the original users' messages to the living model with the persona as its instructions, measures every rule on the new replies, compares them with the original model, and tunes the instructions until the voice matches or the tuning budget runs out. The user always sees the numbers, never a claim.

## Requirements

### Requirement 1: Replay on a living model

**User Story:** As a user, I want the old conversations replayed on a living model, so that I can see whether the voice came back.

#### Acceptance Criteria

1. WHEN the user starts a port THEN the system SHALL send up to 20 of the original user messages (scrubbed) to the chosen living model with the persona as the system prompt.
2. THE system SHALL send only scrubbed text and the persona, never the original raw file.
3. IF the model call fails for a message THEN the system SHALL mark that message as failed and continue with the rest.

### Requirement 2: Measure fidelity per rule

**User Story:** As a user, I want each rule compared between the old and the new model, so that I know exactly where the voice differs.

#### Acceptance Criteria

1. WHEN new replies arrive THEN the system SHALL compute, for every measured rule, the share of new replies that pass it, next to the original share.
2. THE system SHALL compute an overall fidelity score from 0 to 100, where a rule that passes as often as in the original counts in full and a rule that passes less counts in proportion.
3. THE fidelity score SHALL be 100 when the new replies are the original replies.
4. THE fidelity score SHALL never increase when a new reply is replaced by one that fails more rules.

### Requirement 3: Tune the instructions

**User Story:** As a user, I want Séance to fix the rules that fell short, so that the voice gets closer without me writing prompts.

#### Acceptance Criteria

1. WHEN a rule's new share is more than 10 points below the original share THEN the system SHALL mark it as falling short.
2. WHEN rules fall short THEN the system SHALL strengthen the instructions for those rules and add up to 3 original replies as examples of the voice, and replay again.
3. THE system SHALL tune at most 2 rounds and SHALL keep the best-scoring instructions.
4. WHEN tuning ends THEN the system SHALL show the score of each round and the final instructions, ready to copy.
