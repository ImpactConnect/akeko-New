# Bugfix Requirements Document

## Introduction

The exam simulation mode has three critical defects that create inconsistency with practice mode behavior. These issues affect session status tracking, answer review functionality, and score calculation. Users completing exam sessions experience incorrect status displays, missing AI feedback, and inaccurate scoring, undermining the exam preparation experience.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a user finishes all questions in an exam session and clicks "Finish" before the timer expires THEN the system marks the session as "in progress" in the recent sessions list instead of "completed"

1.2 WHEN a user views the exam simulation summary screen after completing a session THEN the system does not display the "Detailed Answer Review" section with AI feedback for each answer

1.3 WHEN a user selects correct answers during an exam session THEN the system does not properly identify or count these correct answers, resulting in scores showing 0/5 even when correct answers were selected

### Expected Behavior (Correct)

2.1 WHEN a user finishes all questions in an exam session and clicks "Finish" before the timer expires THEN the system SHALL mark the session as "completed" in the recent sessions list

2.2 WHEN a user views the exam simulation summary screen after completing a session THEN the system SHALL display the "Detailed Answer Review" section with AI feedback and explanations for each answer, matching the practice mode behavior

2.3 WHEN a user selects correct answers during an exam session THEN the system SHALL properly identify and count these correct answers, displaying an accurate score that reflects the number of correct responses

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a user completes an exam session by letting the timer expire naturally THEN the system SHALL CONTINUE TO mark the session with the appropriate status

3.2 WHEN a user views the practice mode summary screen THEN the system SHALL CONTINUE TO display the "Detailed Answer Review" section with AI feedback as it currently does

3.3 WHEN a user completes a practice mode session THEN the system SHALL CONTINUE TO calculate and display scores correctly

3.4 WHEN a user navigates through exam questions without finishing THEN the system SHALL CONTINUE TO preserve their progress and allow resumption

3.5 WHEN a user views the recent sessions list for practice mode sessions THEN the system SHALL CONTINUE TO display correct session statuses
