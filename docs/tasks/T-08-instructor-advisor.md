# T-08 Instructor and advisor

Goal: `/courses/{id}/dashboard`, `/concepts/{id}`, materials, question-bank review, `/advisor/*`. Port the behaviours of `dashboard.ts` (`advisorCaseload`, `instructorDashboard`, `conceptDetail`) over L2 data. Names are shown only for taught or assigned students.

Done when: matrix tests show an advisor cannot read an unassigned student (404) and an instructor cannot read another instructor's course.
