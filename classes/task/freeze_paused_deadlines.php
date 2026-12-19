<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

namespace quizaccess_cdexamsave\task;

use quizaccess_cdexamsave\local\control_service;

/**
 * Prevent cron expiry while a monitored attempt awaits a teacher decision.
 *
 * @package    quizaccess_cdexamsave
 * @copyright  2026 Carlos Díaz Bueno
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class freeze_paused_deadlines extends \core\task\scheduled_task {
    /**
     * Return the name displayed in the task list.
     *
     * @return string
     */
    public function get_name(): string {
        return get_string('taskfreezepaused', 'quizaccess_cdexamsave');
    }

    /**
     * Refresh deadlines for attempts awaiting a teacher decision.
     *
     * @return void
     */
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
