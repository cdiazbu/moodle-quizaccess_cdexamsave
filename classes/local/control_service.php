<?php
// This file is part of Moodle - http://moodle.org/

namespace quizaccess_cdexamsave\local;

/** Server-authoritative pause, resume and termination service. */
class control_service {
    public const ACTIVE = 'active';
    public const PAUSED = 'paused';
    public const TERMINATED = 'terminated';

    /** Pause an attempt after a validated focus-loss signal. */
    public static function pause(\stdClass $attempt, \stdClass $session, string $reason, int $now): void {
        global $DB;
        if ($session->controlstate !== self::ACTIVE) {
            return;
        }
        $session->controlstate = self::PAUSED;
        $session->pausedat = $now;
        $session->remainingseconds = self::calculate_remaining($attempt, $now);
        $session->timemodified = $now;
        $DB->update_record('quizaccess_cdexamsave_sess', $session);
        self::freeze_deadline($attempt, $session, $now);
        self::audit($attempt, 'paused', $reason, 0, $now);
    }

    /** Apply a permission-checked teacher decision. */
    public static function control(int $attemptid, string $action, int $actorid): array {
        global $DB;
        $attempt = $DB->get_record('quiz_attempts', ['id' => $attemptid], '*', MUST_EXIST);
        $quiz = $DB->get_record('quiz', ['id' => $attempt->quiz], '*', MUST_EXIST);
        $cm = get_coursemodule_from_instance('quiz', $quiz->id, $quiz->course, false, MUST_EXIST);
        $context = \context_module::instance($cm->id);
        require_capability('quizaccess/cdexamsave:manageattempts', $context);
        if (!in_array($action, ['resume', 'terminate'], true)) {
            throw new \moodle_exception('invalidcontrolaction', 'quizaccess_cdexamsave');
        }
        if (!report_service::can_view_user($cm, $context, (int) $attempt->userid)) {
            throw new \moodle_exception('invalidgroup', 'quizaccess_cdexamsave');
        }
        $session = $DB->get_record('quizaccess_cdexamsave_sess', ['attemptid' => $attemptid], '*', MUST_EXIST);
        // Teacher actions are idempotent. If the browser retries after the
        // first response was lost, return the authoritative current state.
        if (
            ($action === 'resume' && $session->controlstate === self::ACTIVE &&
                in_array($attempt->state, ['inprogress', 'overdue'], true)) ||
            ($action === 'terminate' && $session->controlstate === self::TERMINATED)
        ) {
            return self::client_state($session, $cm);
        }
        if ($session->controlstate !== self::PAUSED || !in_array($attempt->state, ['inprogress', 'overdue'], true)) {
            throw new \moodle_exception('invalidcontrolaction', 'quizaccess_cdexamsave');
        }
        $now = time();
        $transaction = $DB->start_delegated_transaction();

        if ($action === 'resume') {
            $remainingseconds = (int) $session->remainingseconds;
            $session->pausedseconds += max(0, $now - (int) $session->pausedat);
            $session->pausedat = 0;
            $session->remainingseconds = 0;
            $session->controlstate = self::ACTIVE;
            $session->focuslost = 0;
            $session->lostsince = 0;
            $session->decisionby = $actorid;
            $session->timemodified = $now;
            $DB->update_record('quizaccess_cdexamsave_sess', $session);
            self::restore_deadline($attempt, $remainingseconds, $now);
            self::audit($attempt, 'resumed', 'teacher', $actorid, $now);
        } elseif ($action === 'terminate') {
            self::finish_attempt($attemptid, $now);
            $session->controlstate = self::TERMINATED;
            $session->active = 0;
            $session->focuslost = 0;
            $session->lostsince = 0;
            $session->pausedat = 0;
            $session->remainingseconds = 0;
            $session->decisionby = $actorid;
            $session->timemodified = $now;
            $DB->update_record('quizaccess_cdexamsave_sess', $session);
            self::audit($attempt, 'terminated', 'teacher', $actorid, $now);
        }
        $transaction->allow_commit();
        return self::client_state($session, $cm);
    }

    /** Response shared by student heartbeats and teacher actions. */
    public static function client_state(\stdClass $session, \stdClass $cm): array {
        return [
            'accepted' => true,
            'servertime' => time(),
            'controlstate' => $session->controlstate ?: self::ACTIVE,
            'paused' => $session->controlstate === self::PAUSED,
            'terminated' => $session->controlstate === self::TERMINATED,
            'redirecturl' => (new \moodle_url('/mod/quiz/view.php', ['id' => $cm->id]))->out(false),
        ];
    }

    /** End time used in place of Moodle's standard timelimit rule. */
    public static function get_end_time(\stdClass $attempt, \stdClass $quiz) {
        global $DB;
        if (empty($quiz->timelimit)) {
            return false;
        }
        $session = $DB->get_record('quizaccess_cdexamsave_sess', ['attemptid' => $attempt->id]);
        if (!$session) {
            return (int) $attempt->timestart + (int) $quiz->timelimit;
        }
        if ($session->controlstate === self::PAUSED && $session->remainingseconds > 0) {
            return time() + (int) $session->remainingseconds;
        }
        return (int) $attempt->timestart + (int) $quiz->timelimit + (int) $session->pausedseconds;
    }

    /** Move timecheckstate forward while the attempt is paused. */
    public static function freeze_deadline(\stdClass $attempt, \stdClass $session, int $now): void {
        global $DB;
        if (empty($session->remainingseconds)) {
            return;
        }
        $deadline = $now + (int) $session->remainingseconds + (2 * MINSECS);
        $DB->set_field('quiz_attempts', 'timecheckstate', $deadline, ['id' => $attempt->id]);
    }

    private static function calculate_remaining(\stdClass $attempt, int $now): int {
        $attemptobj = \mod_quiz\quiz_attempt::create($attempt->id);
        $effectivequiz = $attemptobj->get_quiz();
        if (empty($effectivequiz->timelimit)) {
            return 0;
        }
        return max(1, (int) $attemptobj->get_due_date() - $now);
    }

    private static function restore_deadline(\stdClass $attempt, int $remainingseconds, int $now): void {
        global $DB;
        if ($remainingseconds > 0) {
            $DB->set_field('quiz_attempts', 'timecheckstate', $now + $remainingseconds, ['id' => $attempt->id]);
        }
    }

    private static function audit(\stdClass $attempt, string $action, string $reason, int $actorid, int $now): void {
        global $DB;
        $DB->insert_record('quizaccess_cdexamsave_ctl', (object) [
            'quizid' => $attempt->quiz,
            'attemptid' => $attempt->id,
            'userid' => $attempt->userid,
            'action' => $action,
            'reason' => $reason,
            'actorid' => $actorid,
            'timecreated' => $now,
        ]);
    }

    private static function finish_attempt(int $attemptid, int $now): void {
        $attemptobj = \mod_quiz\quiz_attempt::create($attemptid);
        if (method_exists($attemptobj, 'process_submit')) {
            $attemptobj->process_submit($now, false);
            $attemptobj->process_grade_submission($now);
        } else {
            $attemptobj->process_finish($now, false, $now, false);
        }
    }
}
