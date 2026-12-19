<?php
// This file is part of Moodle - http://moodle.org/

namespace quizaccess_cdexamsave\task;

use quizaccess_cdexamsave\local\control_service;

/** Prevent cron expiry while a monitored attempt awaits a teacher decision. */
class freeze_paused_deadlines extends \core\task\scheduled_task {
    public function get_name(): string {
        return get_string('taskfreezepaused', 'quizaccess_cdexamsave');
    }

    public function execute(): void {
        global $DB;
        $sql = "SELECT s.*, qa.state
                  FROM {quizaccess_cdexamsave_sess} s
                  JOIN {quiz_attempts} qa ON qa.id = s.attemptid
                 WHERE s.controlstate = :paused
                   AND qa.state IN ('inprogress', 'overdue')";
        $records = $DB->get_recordset_sql($sql, ['paused' => control_service::PAUSED]);
        foreach ($records as $record) {
            $attempt = (object) ['id' => $record->attemptid];
            control_service::freeze_deadline($attempt, $record, time());
        }
        $records->close();
    }
}
