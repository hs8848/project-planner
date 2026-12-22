# Project Planning Application with known Capacity & Demand

## Vision
Produce a Project Planning Application giving the user the ability to drag and drop tasks into a sprint plan for one or more Projects

## Inputs for each Project
|Input|Detail|Source|
|---|---|---|
|Capacity|Team's available capacity in Story Points (SP) per sprint|In the Capacity CSV file uploaded by user|
|Capacity Split|Capacity split by skillset i.e. BA, Dev, QA|In the Capacity CSV file uploaded by user|
|Sprint Schedule|Start and end dates of sprints for the Plan|In the Capacity CSV file uploaded by user|
|Effort Estimates|Effort estimate in SP for Features aka Tasks|CSV file with Features and effort estimates uploaded by user|

## General Information
- BA stands for Business Analysts. BAs perform `Analysis` Tasks
- Dev stands for Developers. Devs perform `Build` Tasks
- QA stands for Quality Assurance Engineers. QAs perform `Testing` Tasks
- Numeric value under BA, Dev and QA columns in the capacity file, against each Sprint are available capacity in SP
- Sprints start on a Monday and end on the Friday of the next week.
- Sprint-01 starts on 04-Jan-2027, ends on 15-Jan-2027. Sprint-02 starts on 18-Jan-2027 and so on.
- Numeric value under BA, Dev and QA columns in the input csv file, against each Feature are effort estimates for that Feature in SP

## Authentication
- For now, provide a default user id and password: User ID: user, Password: password
- In the future, multiple users and user authentication module will be added. Not now. 

## Home Page on Login
- On login, user can create a new project, giving it a name. 
- User should have the ability to Save a project. On save, the Capacity, Estimates, current status of allocation of Tasks and the Plan to be saved to a json file on the server. 
- User can also retrieve any previously saved versions of plans on login. User can either choose to load a previously saved project and continue working on it OR create a new project. 
- User should be able to switch between projects 
- Save all unsaved projects on Logout

## Tabs
- Project name should be shown on top and should have three tabs: Plan, Capacity, Estimates

## Plan Tab
- Plan tab on the browser must have two sections on the screen - Plan section & Tasks section
- App must allow the user to drag Features from the Task section to the Plan section
- When a Feature is dragged into the Plan section, it must be dropped into either the BA, Dev or QA column
- When a Feature is dropped into the BA column, the Feature consumes the BA capacity for the sprint and the available BA capacity in the sprint is reduced by the BA estimate of the Feature. In the Tasks section, the BA estimate for the Feature is reduced to 0
- Similar functionality to be implemented when a Feature is moved to a Dev colum or QA column.
- When a Feature has been fully allocated to a Sprint i.e. BA, Dev and QA estimate reduced to 0, the Feature must no longer appear in the Tasks section.
- In other words, the Task section must have only those Features which have not been fully allocated to sprints
- User must be able to remove an allocated Task from the Plan section. When removed from Plan section, the task for the Feature is added back in the Tasks section
- Planning window starts on 04-Jan-2027 from Sprint-01.
- Each sprint in the plan shows the columns Stream, Sprint Start and End dates, Feature ID, Feature, Task, BA SP, Dev SP and QA SP
- Each sprint can have multiple Features added to it
- Each sprint can (and will) have multiple lines for various Tasks of the same Feature (e.g. Analaysis, Build, Testing)
- At the end of each Sprint line, show a line with the effort estimate total for items in the sprint for each of the BA, Dev, QA columns
- Below the effort estimate total, show the Capacity total for the sprint
- Below the Capacity total, show a row with Surplus/Deficit for the sprint, calculated as `Capacity - Estimate` for the sprint.
- Highlight deficits with white text on a red background and surpluses with white text on a green background. When estimates exceed capacity in a sprint, it is a deficit. When capacity exceeds estimates, it is a surplus.
- A `Save` button to save the current state of plan, capacity and estimates into a file (json format) for the project
- A `Load Plan` button to upload a saved file and populate all tabs - Capacity, Estimates, Tasks section of Plan tab and the Plan.

### Tasks section within Plan tab
- Tasks are Features, Features are Tasks
- Tasks section is empty on start-up
- For Features to appear in the Tasks section, user must go to the Estimates section and upload a file. Features uploaded via this file will appear in the Tasks section of the plan page
- CSV file containing tasks (Features) must have the following columns: Stream, Feature ID, Feature, BA SP, Dev SP, QA SP, Total Effort Estimate. Ignore any other columns
- Ignore any row in the input file that does not have these mandatory columns. Blank values for BA SP, Dev SP and QA SP are permitted though. Blank value indicates 0. 
- File can have its header in row 1 or two or 3.

## Capacity Tab
- Capacity tab to be empty on applicatin start-up.
- User to upload a CSV file with capacity details into this tab.
- File must contain columns Sprint, Sprint Start Date, Sprint End Date, BA SP, Dev SP, QA SP
- Capacity should add up the BA, Dev and QA SP and show as total for each sprint.
- Show capacity for the entire year, till the last sprint of the year
- In case capacity data is not available, extend the last known sprint capacity for the rest of the year

## Estimates Tab
- Estimates tab to be empty on application start-up
- User to upload a csv file via this tab containing features and their effort estimates.
- Features uploaded via this file will appear in the Tasks section of the plan page
- CSV file containing tasks (Features) must have the following columns: Stream, Feature ID, Feature, BA SP, Dev SP, QA SP, Total Effort Estimate. Ignore any other columns
- Ignore any row in the file that does not have these mandatory columns.
- File can have its header in row 1 or 2 or 3.
- BA SP, Dev SP, QA SP, Total Effort Estimate - These columns contain the BA, Dev & QA effort estimates for each item.
- Blank values of estimates to be considered as 0

## General Formatting
- Denote all sprints as S-xxx where xxx is the Sprint Number with padded zeroes e.g. S-001, S-002 and so on.
- Show the Tasks as cards with the remaining (unallocated) BA, Dev, QA estimates
- Make the application look and feel stunning - with a light and dark mode options. Default should be light mode
- The Plan section and Tasks section should have a scroll feature. That is, user should be able to drag any Feature from Tasks and scroll up to the starting sprint or scroll down to the bottom-most sprint to add the task.
