# Requirements Document

## Introduction

Séance never claims a perfect copy; it shows how close the revived voice is. This feature proves fidelity three independent ways: a blind test a person plays, the same blind test played by an AI judge, and a numeric style match. Each result comes with how likely it is to happen by pure chance, so a lucky streak is never sold as proof.

## Requirements

### Requirement 1: Blind séance test (person)

**User Story:** As a user, I want to guess which reply came from the original model, so that I can see for myself whether the revived voice is convincing.

#### Acceptance Criteria

1. WHEN the user starts the blind test THEN the system SHALL show pairs of replies to the same message, one original and one revived, in a random order the user cannot see.
2. THE system SHALL place the original first in about half of the pairs and SHALL derive the order from a seed so the test can be replayed.
3. WHEN the user finishes THEN the system SHALL show how many they got right and the chance of scoring at least that well by guessing.
4. WHEN the user's accuracy is not better than chance (chance of that score by guessing above 5%) THEN the system SHALL say the voices could not be told apart.

### Requirement 2: Blind test by an AI judge

**User Story:** As a user, I want an AI judge to take the same blind test, so that the result does not depend on one person.

#### Acceptance Criteria

1. WHEN the user asks for the judge THEN the system SHALL send the same pairs, without saying which is original, and a short description of the original voice.
2. THE judge's answers SHALL be scored exactly like a person's (accuracy and chance).

### Requirement 3: Style match

**User Story:** As a user, I want a numeric style match, so that I can compare models objectively.

#### Acceptance Criteria

1. THE system SHALL describe each reply by a style vector (length, sentence length, questions, exclamations, lists, headings, emoji, commas, first and second person).
2. THE style match SHALL be 100 when the two sets of replies are the same and SHALL be symmetric.
3. THE style match SHALL be between 0 and 100.

### Requirement 4: The proof report

**User Story:** As a user, I want one report that shows all three results, so that I can share how close the voice came back.

#### Acceptance Criteria

1. WHEN at least one proof has run THEN the system SHALL show a report with the blind-test results, the judge result and the style match.
2. THE report SHALL never call the copy perfect, and SHALL state the number of pairs each result is based on.
