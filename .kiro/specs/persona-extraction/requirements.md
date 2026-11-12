# Requirements Document

## Introduction

From the cleaned replies of the retired model, Séance writes down how it behaved, as rules that can be checked. Each rule is written in EARS form for people and carries a machine check for tests, so the persona is a spec, not a vibe. The persona can be exported as a Kiro steering file so the old model's style keeps living inside Kiro.

## Requirements

### Requirement 1: Measure the voice

**User Story:** As a user, I want Séance to measure how the old model wrote, so that its style is captured with numbers, not guesses.

#### Acceptance Criteria

1. WHEN a corpus of replies is given THEN the system SHALL compute a fingerprint: reply length in words (median and 90th percentile), share of replies that end with a question, share that use bullet or numbered lists, share that use headings, emoji per reply, exclamation marks per reply, and the most common opening words.
2. THE fingerprint SHALL be deterministic: the same corpus SHALL always give the same fingerprint.
3. WHEN the corpus is empty THEN the system SHALL return an empty fingerprint and SHALL NOT produce rules.

### Requirement 2: Write the behaviour as rules

**User Story:** As a user, I want the old model's habits written as clear rules, so that I can read, edit and test them.

#### Acceptance Criteria

1. WHEN a fingerprint is ready THEN the system SHALL turn each strong habit into a rule written in EARS form (for example "THE assistant SHALL keep replies under 80 words").
2. EACH rule SHALL carry a machine check (a check type and its parameters) and the share of the original replies that pass it.
3. THE system SHALL only keep a rule when at least 70% of the original replies pass its check.
4. WHEN the user asks for deeper rules THEN the system SHALL ask a language model for situational rules (WHEN ... THE assistant SHALL ...) using only scrubbed text, and SHALL mark them as "judged" rules.

### Requirement 3: Check any reply against the persona

**User Story:** As a developer, I want to check a new reply against the persona, so that a living model can be tuned and proven.

#### Acceptance Criteria

1. WHEN a reply is checked THEN the system SHALL return, for each measurable rule, whether it passes.
2. THE checks SHALL be pure functions with no network access.
3. WHEN all original replies are checked against rules derived from them THEN each rule's pass share SHALL equal the share stored in the rule.

### Requirement 4: Export the persona

**User Story:** As a Kiro user, I want the persona as a steering file, so that my favourite old model's style lives inside Kiro.

#### Acceptance Criteria

1. WHEN the user exports THEN the system SHALL produce a Markdown steering file with front matter `inclusion: always` and the rules in EARS form.
2. WHEN the user exports THEN the system SHALL also produce a plain system prompt for any model provider.
