# Requirements Document

## Introduction

Bringing a voice back is only useful if it is affordable. This feature runs the revived instructions on several living models, scores each one's fidelity, estimates what it costs to run, and recommends the best value, so a team can say "same voice, much cheaper" with numbers behind it.

## Requirements

### Requirement 1: Try several living hosts

**User Story:** As a team lead, I want the revived voice tried on several models, so that I can choose where it should live.

#### Acceptance Criteria

1. WHEN the user starts the host comparison THEN the system SHALL replay the same messages with the same instructions on every selected host.
2. FOR each host THE system SHALL compute a fidelity score that combines the rule score and the style match (equal weight).
3. IF a host fails for every message THEN the system SHALL show it as failed and SHALL NOT rank it.

### Requirement 2: Estimate cost

**User Story:** As a team lead, I want the running cost of each host, so that I can compare them fairly.

#### Acceptance Criteria

1. THE system SHALL estimate the cost of 1,000 replies per host from its price per million input and output tokens and the measured average prompt and reply length (4 characters per token).
2. THE prices SHALL be listed in one table with the date they were checked, and SHALL be easy to update.
3. THE cost estimate SHALL never decrease when replies get longer.
4. WHEN the original model's price is known THEN the system SHALL show each host's saving against it as a percentage.

### Requirement 3: Recommend the best value

**User Story:** As a team lead, I want one clear recommendation, so that I do not have to read a table to decide.

#### Acceptance Criteria

1. THE system SHALL rank hosts by fidelity, highest first, and by cost when fidelity is equal.
2. THE system SHALL mark as "best value" the cheapest host whose fidelity is within 3 points of the best fidelity.
3. THE recommendation SHALL state the fidelity, the cost per 1,000 replies and the saving.
