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

/**
 * Teacher-facing live report.
 *
 * @package    quizaccess_cdexamsave
 * @copyright  2026 Carlos Díaz Bueno
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../../../config.php');

$cmid = required_param('cmid', PARAM_INT);
$cm = get_coursemodule_from_id('quiz', $cmid, 0, false, MUST_EXIST);
$course = $DB->get_record('course', ['id' => $cm->course], '*', MUST_EXIST);
$quiz = $DB->get_record('quiz', ['id' => $cm->instance], '*', MUST_EXIST);
require_login($course, false, $cm);
$context = context_module::instance($cm->id);
require_capability('quizaccess/cdexamsave:viewreport', $context);

$groupid = groups_get_activity_group($cm, true);
$url = new moodle_url('/mod/quiz/accessrule/cdexamsave/report.php', ['cmid' => $cm->id]);
$PAGE->set_url($url);
$PAGE->set_context($context);
$PAGE->set_course($course);
$PAGE->set_cm($cm);
$PAGE->set_pagelayout('incourse');
$PAGE->set_title(get_string('reportfor', 'quizaccess_cdexamsave', format_string($quiz->name)));
$PAGE->set_heading(format_string($course->fullname));

$refreshseconds = (int) get_config('quizaccess_cdexamsave', 'reportrefresh');
$refreshseconds = max(2, min(30, $refreshseconds ?: 3));
$exportparams = [
    'cmid' => $cm->id,
    'group' => $groupid,
];
$incidentexporturl = new moodle_url(
    '/mod/quiz/accessrule/cdexamsave/export.php',
    $exportparams + ['mode' => 'incidents']
);
$summaryexporturl = new moodle_url(
    '/mod/quiz/accessrule/cdexamsave/export.php',
    $exportparams + ['mode' => 'summary']
);
$PAGE->requires->js_call_amd('quizaccess_cdexamsave/live_report', 'init', [[
    'cmId' => (int) $cm->id,
    'groupId' => (int) $groupid,
    'refreshMs' => $refreshseconds * 1000,
    'strings' => [
        'live' => get_string('live', 'quizaccess_cdexamsave'),
        'paused' => get_string('paused', 'quizaccess_cdexamsave'),
        'lastUpdated' => get_string('lastupdated', 'quizaccess_cdexamsave', '{$a}'),
        'pause' => get_string('pauserefresh', 'quizaccess_cdexamsave'),
        'resume' => get_string('resumerefresh', 'quizaccess_cdexamsave'),
        'notificationsEnabled' => get_string('notificationsenabled', 'quizaccess_cdexamsave'),
        'notificationsDenied' => get_string('notificationsdenied', 'quizaccess_cdexamsave'),
        'notificationTitle' => get_string('notificationtitle', 'quizaccess_cdexamsave'),
        'notificationBody' => get_string('notificationbody', 'quizaccess_cdexamsave', (object) [
            'student' => '{$student}',
            'reason' => '{$reason}',
        ]),
        'noAttempts' => get_string('noactiveattempts', 'quizaccess_cdexamsave'),
        'noFilteredAttempts' => get_string('nofilteredattempts', 'quizaccess_cdexamsave'),
        'noIncidents' => get_string('noincidents', 'quizaccess_cdexamsave'),
        'pollError' => get_string('pollerror', 'quizaccess_cdexamsave'),
        'resumeAttempt' => get_string('resumeattempt', 'quizaccess_cdexamsave'),
        'terminateAttempt' => get_string('terminateattempt', 'quizaccess_cdexamsave'),
        'resumeConfirm' => get_string('resumeconfirm', 'quizaccess_cdexamsave'),
        'terminateConfirm' => get_string('terminateconfirm', 'quizaccess_cdexamsave'),
        'cancel' => get_string('cancel'),
        'controlError' => get_string('controlerror', 'quizaccess_cdexamsave'),
        'currentPart' => get_string('currentpart', 'quizaccess_cdexamsave'),
        'activeTime' => get_string('activetime', 'quizaccess_cdexamsave'),
        'attentionDecision' => get_string('attentiondecision', 'quizaccess_cdexamsave'),
        'incidents' => get_string('incidentcount', 'quizaccess_cdexamsave'),
        'lastSignal' => get_string('lastheartbeat', 'quizaccess_cdexamsave'),
        'page' => get_string('page'),
        'statusUpdated' => get_string('statusupdated', 'quizaccess_cdexamsave'),
    ],
]]);

echo $OUTPUT->header();
echo html_writer::start_tag('header', ['class' => 'cdexamsave-hero']);
echo html_writer::start_div('cdexamsave-hero-copy');
echo html_writer::tag('span', get_string('live', 'quizaccess_cdexamsave'), ['class' => 'cdexamsave-hero-live']);
echo html_writer::tag('p', get_string('livereport', 'quizaccess_cdexamsave'), ['class' => 'cdexamsave-eyebrow']);
echo html_writer::tag('h1', format_string($quiz->name));
echo html_writer::tag('p', get_string('reportintro', 'quizaccess_cdexamsave'));
echo html_writer::end_div();
$quizurl = new moodle_url('/mod/quiz/view.php', ['id' => $cm->id]);
echo html_writer::link($quizurl, '← ' . get_string('backtoquiz', 'quizaccess_cdexamsave'), [
    'class' => 'cdexamsave-hero-back',
]);
echo html_writer::end_tag('header');

if (!$DB->record_exists('quizaccess_cdexamsave', ['quizid' => $quiz->id, 'enabled' => 1])) {
    echo $OUTPUT->notification(get_string('reportdisabled', 'quizaccess_cdexamsave'), 'warning');
}

if (groups_get_activity_groupmode($cm)) {
    echo html_writer::start_div('mb-3');
    groups_print_activity_menu($cm, $url);
    echo html_writer::end_div();
}

echo html_writer::start_div('cdexamsave-report', ['id' => 'cdexamsave-report']);
echo html_writer::start_div('cdexamsave-toolbar');
echo html_writer::tag('span', get_string('live', 'quizaccess_cdexamsave'), [
    'id' => 'cdexamsave-live-state',
    'class' => 'cdexamsave-live-pill',
]);
echo html_writer::tag('span', '', ['id' => 'cdexamsave-updated', 'aria-live' => 'polite']);
echo html_writer::start_div('cdexamsave-toolbar-actions');
echo html_writer::tag('button', get_string('refreshnow', 'quizaccess_cdexamsave'), [
    'type' => 'button',
    'id' => 'cdexamsave-refresh',
    'class' => 'btn btn-secondary',
]);
echo html_writer::tag('button', get_string('pauserefresh', 'quizaccess_cdexamsave'), [
    'type' => 'button',
    'id' => 'cdexamsave-pause',
    'class' => 'btn btn-outline-secondary',
]);
echo html_writer::tag('button', get_string('enablenotifications', 'quizaccess_cdexamsave'), [
    'type' => 'button',
    'id' => 'cdexamsave-notifications',
    'class' => 'btn btn-outline-secondary',
]);
if (has_capability('quizaccess/cdexamsave:exportreport', $context)) {
    echo html_writer::link($summaryexporturl, get_string('exportsummarycsv', 'quizaccess_cdexamsave'), [
        'class' => 'btn btn-primary',
    ]);
    echo html_writer::link($incidentexporturl, get_string('exportincidentscsv', 'quizaccess_cdexamsave'), [
        'class' => 'btn btn-outline-primary',
    ]);
}
echo html_writer::end_div();
echo html_writer::end_div();

echo html_writer::div('', 'alert alert-danger d-none', [
    'id' => 'cdexamsave-error',
    'role' => 'alert',
]);

$cards = [
    'active' => 'activeattempts',
    'attention' => 'attentionnow',
    'review' => 'reviewpriority',
    'connected' => 'connectedattempts',
    'incidents' => 'totalincidents',
];
echo html_writer::start_div('cdexamsave-summary');
foreach ($cards as $id => $stringkey) {
    echo html_writer::start_div('cdexamsave-card cdexamsave-card-' . $id);
    echo html_writer::tag('span', '0', [
        'id' => 'cdexamsave-count-' . $id,
        'class' => 'cdexamsave-card-value',
    ]);
    echo html_writer::tag('span', get_string($stringkey, 'quizaccess_cdexamsave'), [
        'class' => 'cdexamsave-card-label',
    ]);
    echo html_writer::end_div();
}
echo html_writer::end_div();

echo html_writer::tag('h3', get_string('participants', 'quizaccess_cdexamsave'), ['class' => 'mt-4']);
echo html_writer::start_div('cdexamsave-filters');
echo html_writer::tag('label', get_string('searchattempts', 'quizaccess_cdexamsave'), [
    'for' => 'cdexamsave-search',
    'class' => 'sr-only',
]);
echo html_writer::empty_tag('input', [
    'type' => 'search',
    'id' => 'cdexamsave-search',
    'class' => 'form-control',
    'placeholder' => get_string('searchattemptsplaceholder', 'quizaccess_cdexamsave'),
]);
echo html_writer::tag('label', get_string('filterlabel', 'quizaccess_cdexamsave'), [
    'for' => 'cdexamsave-filter',
    'class' => 'sr-only',
]);
echo html_writer::select([
    'all' => get_string('filterall', 'quizaccess_cdexamsave'),
    'review' => get_string('filterreview', 'quizaccess_cdexamsave'),
    'attention' => get_string('filterattention', 'quizaccess_cdexamsave'),
    'disconnected' => get_string('filterdisconnected', 'quizaccess_cdexamsave'),
], 'cdexamsave-filter', 'all', false, [
    'id' => 'cdexamsave-filter',
    'class' => 'custom-select',
]);
echo html_writer::end_div();
echo html_writer::div('', 'cdexamsave-participant-grid', [
    'id' => 'cdexamsave-participants-body',
    'aria-live' => 'polite',
]);

echo html_writer::tag('h3', get_string('recentincidents', 'quizaccess_cdexamsave'), ['class' => 'mt-4']);
echo html_writer::start_div('table-responsive');
echo html_writer::start_tag('table', ['class' => 'table table-sm table-hover cdexamsave-table']);
echo html_writer::start_tag('thead');
echo html_writer::start_tag('tr');
foreach (['student', 'attempt', 'started', 'ended', 'duration', 'reason'] as $key) {
    echo html_writer::tag('th', get_string($key, 'quizaccess_cdexamsave'), ['scope' => 'col']);
}
echo html_writer::end_tag('tr');
echo html_writer::end_tag('thead');
echo html_writer::tag('tbody', '', ['id' => 'cdexamsave-incidents-body']);
echo html_writer::end_tag('table');
echo html_writer::end_div();

echo html_writer::div(get_string('reviewdisclaimer', 'quizaccess_cdexamsave'), 'alert alert-info mt-4');
echo html_writer::div(get_string('privacywarning', 'quizaccess_cdexamsave'), 'alert alert-light mt-4');
echo html_writer::start_div('cdexamsave-dialog-backdrop', ['id' => 'cdexamsave-control-dialog', 'hidden' => 'hidden']);
echo html_writer::start_tag('section', [
    'class' => 'cdexamsave-dialog',
    'role' => 'alertdialog',
    'aria-modal' => 'true',
    'aria-labelledby' => 'cdexamsave-dialog-title',
]);
echo html_writer::tag('div', '!', ['class' => 'cdexamsave-dialog-icon', 'id' => 'cdexamsave-dialog-icon']);
echo html_writer::tag('h2', '', ['id' => 'cdexamsave-dialog-title']);
echo html_writer::tag('p', '', ['id' => 'cdexamsave-dialog-message']);
echo html_writer::start_div('cdexamsave-dialog-actions');
echo html_writer::tag('button', get_string('cancel'), [
    'type' => 'button', 'class' => 'btn btn-light', 'id' => 'cdexamsave-dialog-cancel',
]);
echo html_writer::tag('button', '', [
    'type' => 'button', 'class' => 'btn btn-primary', 'id' => 'cdexamsave-dialog-confirm',
]);
echo html_writer::end_div();
echo html_writer::end_tag('section');
echo html_writer::end_div();
echo html_writer::div('', 'cdexamsave-toast', ['id' => 'cdexamsave-toast', 'hidden' => 'hidden', 'role' => 'status']);
echo html_writer::tag('noscript', get_string('noscript', 'quizaccess_cdexamsave'), ['class' => 'alert alert-warning']);
echo html_writer::end_div();
echo $OUTPUT->footer();
