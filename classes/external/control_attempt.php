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

namespace quizaccess_cdexamsave\external;

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use quizaccess_cdexamsave\local\control_service;

/**
 * Teacher endpoint for a paused attempt.
 *
 * @package    quizaccess_cdexamsave
 * @copyright  2026 Carlos Díaz Bueno
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class control_attempt extends external_api {
    /**
     * Describe the attempt identifier and action.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'attemptid' => new external_value(PARAM_INT, 'Quiz attempt ID'),
            'action' => new external_value(PARAM_ALPHA, 'resume or terminate'),
        ]);
    }

    /**
     * Apply the requested teacher decision.
     *
     * @param int $attemptid Quiz attempt ID.
     * @param string $action Control action.
     * @return array
     */
    public static function execute(int $attemptid, string $action): array {
        global $DB, $USER;
        $params = self::validate_parameters(self::execute_parameters(), compact('attemptid', 'action'));
        $attempt = $DB->get_record('quiz_attempts', ['id' => $params['attemptid']], 'id,quiz', MUST_EXIST);
        $quiz = $DB->get_record('quiz', ['id' => $attempt->quiz], 'id,course', MUST_EXIST);
        $cm = get_coursemodule_from_instance('quiz', $quiz->id, $quiz->course, false, MUST_EXIST);
        $course = $DB->get_record('course', ['id' => $quiz->course], '*', MUST_EXIST);
        require_login($course, false, $cm);
        self::validate_context(\context_module::instance($cm->id));
        return control_service::control($params['attemptid'], $params['action'], (int) $USER->id);
    }

    /**
     * Describe the updated monitoring state.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return record_signal::state_structure();
    }
}
