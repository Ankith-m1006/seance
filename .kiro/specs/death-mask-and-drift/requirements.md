# Requirements Document

## Introduction

Providers retire models on a few months' notice, and they sometimes change a model behind the same name without saying so. This feature takes a **death mask** of a model while it is still alive: a fixed set of probe messages, the model's replies, and how much its replies naturally vary. Later, a **drift watch** replays the same probes and says whether the model still behaves the same. A Kiro hook takes the mask as soon as a deprecation notice for a watched model appears in the project.

## Requirements

### Requirement 1: Choose the probes

**User Story:** As a team lead, I want a fixed, representative set of probe messages, so that every later check asks the model exactly the same things.

#### Acceptance Criteria

1. THE system SHALL pick up to 12 probe messages from the cleaned user messages, with no duplicates.
2. THE same messages and the same seed SHALL always give the same probes, in the same order.
3. IF there are fewer messages than the probe count THEN the system SHALL use all of them.

### Requirement 2: Take the death mask

**User Story:** As a team lead, I want a snapshot of how a model answers while it is still alive, so that I can rebuild or check its voice after it is retired or changed.

#### Acceptance Criteria

1. WHEN the user takes a mask THEN the system SHALL replay every probe twice with the same instructions on the chosen model.
2. THE mask SHALL store the model, the date, the instructions, the probes, the first set of replies, the measured rules and the share of replies passing each, and a noise floor: the drift between the two replays.
3. IF fewer than half of the probes get a reply in either replay THEN the system SHALL NOT save a mask and SHALL say why.
4. THE mask SHALL be a single JSON file the user can download and keep.

### Requirement 3: Measure drift

**User Story:** As a team lead, I want to know whether a model still behaves like its mask, so that a silent provider change does not reach my users unnoticed.

#### Acceptance Criteria

1. WHEN the user checks a mask THEN the system SHALL replay its probes with its instructions on the same model and compute a drift score from 0 to 100.
2. THE drift score SHALL be the mean of a style drift (100 minus the style match), a rule drift (100 times the mean absolute change in each measured rule's pass share) and, when the mask has a wording baseline, a wording drift (how far the word overlap with the mask's replies fell below the overlap between the mask's own two replays).
3. Replies identical to the mask SHALL give a drift of 0, and the drift SHALL never exceed 100.
4. THE verdict SHALL be "stable" when the drift is at most the noise floor plus 5, "drifted" when it is above both 20 and twice the noise floor, and "watch" otherwise.
5. THE report SHALL list the rules whose pass share changed most, largest change first.
6. IF fewer than half of the probes get a reply THEN the verdict SHALL be "unchecked", never "stable".

### Requirement 4: Catch deprecation notices

**User Story:** As a team lead, I want the mask taken as soon as a retirement is announced, so that I never miss the last chance to capture a model.

#### Acceptance Criteria

1. THE system SHALL find, in a text, each line that names a watched model together with a retirement word (deprecate, retire, sunset, shut down, end of life).
2. FOR each such line THE system SHALL report the model and, if present, the date in it (YYYY-MM-DD or "Month D, YYYY").
3. A model that is only mentioned, with no retirement word on the same line, SHALL NOT be reported.
4. A Kiro hook SHALL run when the watched-models file or a saved deprecation notice changes, and SHALL ask the agent to take masks for every newly reported model.
