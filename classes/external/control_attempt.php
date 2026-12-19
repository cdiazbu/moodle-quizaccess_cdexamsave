<?php
// This file is part of Moodle - http://moodle.org/

namespace quizaccess_cdexamsave\external;

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use quizaccess_cdexamsave\local\control_service;

/** Teacher endpoint for a paused attempt. */
class control_attempt extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'attemptid' => new external_value(PARAM_INT, 'Quiz attempt ID'),
            'action' => new external_value(PARAM_ALPHA, 'resume or terminate'),
        ]);
    }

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

    public static function execute_returns(): external_single_structure {
        return record_signal::state_structure();
    }
}

