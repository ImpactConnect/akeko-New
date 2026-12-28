import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:intl/intl.dart';
import '../shared/daily_image_quotas_card.dart';

class CreditsManagementView extends StatefulWidget {
  const CreditsManagementView({super.key});

  @override
  State<CreditsManagementView> createState() => _CreditsManagementViewState();
}

class _CreditsManagementViewState extends State<CreditsManagementView>
    with SingleTickerProviderStateMixin {
  final _db = FirebaseFirestore.instance;
  final _functions = FirebaseFunctions.instance;
  late TabController _tabController;

  List<Map<String, dynamic>> _plans = [];
  List<Map<String, dynamic>> _codes = [];
  List<Map<String, dynamic>> _subscriptions = [];
  Map<String, int> _creditCosts = {};
  Map<String, int> _monetizationSettings = {};
  final _paystackPublicKeyCtrl = TextEditingController();

  bool _loading = true;
  bool _savingConfig = false;
  String _audienceFilter = 'all';
  String _planSearch = '';
  String _codeTypeFilter = 'all';
  String _codeSearch = '';
  String _subStatusFilter = 'all';
  int? _totalActiveSubsCount;
  int? _totalCodesCount;
  int? _totalActiveCodesCount;

  // User wallet lookup & adjust state
  final _lookupEmailCtrl = TextEditingController();
  Map<String, dynamic>? _lookedUpUser;
  List<Map<String, dynamic>> _lookedUpParentLinks = [];
  bool _lookingUpUser = false;
  final _adjustCreditsCtrl = TextEditingController();
  final _adjustVoiceCtrl = TextEditingController();
  final _adjustImagesCtrl = TextEditingController();
  final _adjustReasonCtrl = TextEditingController();
  bool _adjustingWallet = false;

  // Controllers for Registration Bonuses & Guardrails
  final Map<String, TextEditingController> _monControllers = {};
  final Map<String, TextEditingController> _costControllers = {};

  static const _audienceLabels = <String, String>{
    'all': 'All',
    'student': 'Student',
    'parent': 'Parent / Family',
    'institution': 'School / Institution',
    'sponsor': 'Sponsor / Cohort',
    'addon': 'Add-On Packs',
  };

  static const _entitlementMeta = <String, String>{
    'ai_tutor_text': 'AI Text Tutor',
    'ai_tutor_voice': 'Voice Tutor (STT + TTS)',
    'hd_visual_illustrations': 'New HD Visual Illustrations',
    'exam_prep_cbt': 'Exam Prep & CBT',
    'theory_ai_grading': 'Theory AI Grading',
    'study_planner': 'Study Planner',
    'career_advisor': 'Career Advisor',
    'resume_studio_ai': 'Resume Studio AI',
    'mock_interview': 'AI Mock Interview',
    'curriculum_push': 'Curriculum & Scheme Push',
    'weakness_exam_generator': 'Weakness-Based Exams',
    'analytics_csv_export': 'Analytics CSV Export',
  };

  static const _defaultMonetization = <String, int>{
    'student_signup_bonus_credits': 50,
    'student_signup_bonus_voice_turns': 5,
    'student_signup_bonus_hd_images': 0,
    'parent_signup_bonus_credits': 25,
    'managed_child_signup_bonus_credits': 30,
    'school_enrolled_student_bonus_credits': 30,
    'sponsor_signup_bonus_credits': 0,
    'free_parent_max_children': 1,
    'free_daily_hd_image_cap': 2,
    'unlimited_daily_hd_image_cap': 5,
    'school_pilot_seat_limit': 25,
    'school_pilot_credit_pool': 250,
    'school_pilot_validity_days': 30,
    'low_credit_warning_threshold': 10,
  };

  static const _defaultCreditCosts = <String, int>{
    'tutor_chat': 1,
    'voice_tutor_session': 5,
    'voice_tutor_turn': 3,
    'tutor_visual_illustration': 3,
    'note_summarize': 2,
    'exam_hint': 1,
    'exam_evaluate': 1,
    'exam_teach': 1,
    'exam_analyze_results': 2,
    'theory_evaluate': 3,
    'career_assessment': 5,
    'resume_generate': 5,
    'resume_extract_url': 1,
    'resume_tailor': 2,
    'resume_optimize': 2,
    'resume_finetune': 2,
    'study_insight': 1,
  };

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 5, vsync: this);
    _tabController.addListener(() {
      if (mounted) setState(() {});
    });
    for (final entry in _defaultMonetization.entries) {
      _monControllers[entry.key] = TextEditingController(text: entry.value.toString());
    }
    for (final entry in _defaultCreditCosts.entries) {
      _costControllers[entry.key] = TextEditingController(text: entry.value.toString());
    }
    _loadAll();
  }

  @override
  void dispose() {
    _tabController.dispose();
    _paystackPublicKeyCtrl.dispose();
    _lookupEmailCtrl.dispose();
    _adjustCreditsCtrl.dispose();
    _adjustVoiceCtrl.dispose();
    _adjustImagesCtrl.dispose();
    _adjustReasonCtrl.dispose();
    for (final c in _monControllers.values) {
      c.dispose();
    }
    for (final c in _costControllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _loadAll() async {
    setState(() => _loading = true);
    await Future.wait([
      _loadPlans(),
      _loadCodes(),
      _loadSubscriptions(),
      _loadSettingsAndCosts(),
      _loadServerCounts(),
    ]);
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _loadServerCounts() async {
    try {
      final results = await Future.wait([
        _db.collection('subscriptions').where('status', isEqualTo: 'active').count().get(),
        _db.collection('sponsor_codes').count().get(),
        _db.collection('sponsor_codes').where('active', isEqualTo: true).count().get(),
      ]);
      if (mounted) {
        setState(() {
          _totalActiveSubsCount = results[0].count;
          _totalCodesCount = results[1].count;
          _totalActiveCodesCount = results[2].count;
        });
      }
    } catch (e) {
      debugPrint('[CreditsStudio] loadServerCounts error: $e');
    }
  }

  Future<void> _loadPlans() async {
    try {
      final snap = await _db.collection('subscription_plans').get();
      final list = snap.docs
          .map((d) => <String, dynamic>{'id': d.id, ...d.data()})
          .toList();
      list.sort((a, b) {
        final oa = (a['sort_order'] as num?)?.toInt() ?? 100;
        final ob = (b['sort_order'] as num?)?.toInt() ?? 100;
        if (oa != ob) return oa.compareTo(ob);
        return ((a['price_ngn'] ?? a['price'] ?? 0) as num)
            .compareTo((b['price_ngn'] ?? b['price'] ?? 0) as num);
      });
      if (mounted) setState(() => _plans = list);
    } catch (e) {
      _showSnack('Failed to load plans: $e', isError: true);
    }
  }

  Future<void> _loadCodes() async {
    try {
      QuerySnapshot<Map<String, dynamic>> snap;
      try {
        snap = await _db
            .collection('sponsor_codes')
            .orderBy('created_at', descending: true)
            .limit(150)
            .get();
      } catch (_) {
        snap = await _db.collection('sponsor_codes').limit(150).get();
      }
      final list = snap.docs
          .map((d) => <String, dynamic>{'id': d.id, ...d.data()})
          .toList();
      list.sort((a, b) {
        final at = (a['created_at'] as Timestamp?)?.millisecondsSinceEpoch ?? 0;
        final bt = (b['created_at'] as Timestamp?)?.millisecondsSinceEpoch ?? 0;
        return bt.compareTo(at);
      });
      if (mounted) setState(() => _codes = list);
    } catch (e) {
      debugPrint('[CreditsStudio] loadCodes error: $e');
    }
  }

  Future<void> _loadSubscriptions() async {
    try {
      QuerySnapshot<Map<String, dynamic>> snap;
      try {
        snap = await _db
            .collection('subscriptions')
            .orderBy('createdAt', descending: true)
            .limit(150)
            .get();
      } catch (_) {
        snap = await _db.collection('subscriptions').limit(150).get();
      }
      final list = snap.docs
          .map((d) => <String, dynamic>{'id': d.id, ...d.data()})
          .toList();
      list.sort((a, b) {
        final at = (a['createdAt'] as Timestamp?)?.millisecondsSinceEpoch ?? 0;
        final bt = (b['createdAt'] as Timestamp?)?.millisecondsSinceEpoch ?? 0;
        return bt.compareTo(at);
      });
      if (mounted) setState(() => _subscriptions = list);
    } catch (e) {
      debugPrint('[CreditsStudio] loadSubscriptions error: $e');
    }
  }

  Future<void> _mutateSubscription({
    required String subscriptionId,
    required String mode,
    int extendDays = 30,
  }) async {
    try {
      await _functions.httpsCallable('manageAdminOperations').call({
        'action': 'cancel_or_extend_subscription',
        'subscriptionId': subscriptionId,
        'mode': mode,
        'extendDays': extendDays,
      });
      _showSnack(
        mode == 'cancel'
            ? 'Subscription cancelled & audit logged.'
            : 'Subscription extended by $extendDays days.',
      );
      await Future.wait([_loadSubscriptions(), _loadServerCounts()]);
    } catch (e) {
      _showSnack('Failed to update subscription: $e', isError: true);
    }
  }

  Future<void> _showCodeRedemptionsDialog(String codeId) async {
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Redemptions — $codeId'),
        content: SizedBox(
          width: 520,
          height: 360,
          child: FutureBuilder<QuerySnapshot<Map<String, dynamic>>>(
            future: _db
                .collection('redeemed_codes')
                .where('code', isEqualTo: codeId)
                .limit(100)
                .get(),
            builder: (context, snap) {
              if (snap.connectionState == ConnectionState.waiting) {
                return const Center(child: CircularProgressIndicator());
              }
              if (snap.hasError) {
                return Center(child: Text('Error loading redemptions: ${snap.error}'));
              }
              final docs = snap.data?.docs ?? [];
              if (docs.isEmpty) {
                return const Center(child: Text('No redemptions recorded for this code yet.'));
              }
              return ListView.separated(
                itemCount: docs.length,
                separatorBuilder: (_, _) => const Divider(height: 1),
                itemBuilder: (_, i) {
                  final d = docs[i].data();
                  final ts = (d['redeemedAt'] ?? d['redeemed_at'] ?? d['createdAt']) as Timestamp?;
                  return ListTile(
                    dense: true,
                    leading: const Icon(Icons.person_outline, size: 18),
                    title: Text((d['userEmail'] ?? d['userId'] ?? d['uid'] ?? docs[i].id).toString()),
                    subtitle: Text(
                      ts != null
                          ? 'Redeemed ${DateFormat('MMM d, y · HH:mm').format(ts.toDate())}'
                          : 'UID: ${d['userId'] ?? d['uid'] ?? '—'}',
                    ),
                  );
                },
              );
            },
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
        ],
      ),
    );
  }

  Future<void> _loadSettingsAndCosts() async {
    try {
      final results = await Future.wait([
        _db.collection('app_config').doc('monetization_settings').get(),
        _db.collection('app_config').doc('credit_costs').get(),
        _db.collection('config').doc('payment').get(),
      ]);

      final mergedMon = Map<String, int>.from(_defaultMonetization);
      if (results[0].exists && results[0].data() != null) {
        for (final entry in results[0].data()!.entries) {
          if (entry.value is num && mergedMon.containsKey(entry.key)) {
            mergedMon[entry.key] = (entry.value as num).toInt();
          }
        }
      }

      final mergedCosts = Map<String, int>.from(_defaultCreditCosts);
      if (results[1].exists && results[1].data() != null) {
        for (final entry in results[1].data()!.entries) {
          if (entry.value is num) {
            mergedCosts[entry.key] = (entry.value as num).toInt();
          }
        }
      }

      final payKey = results[2].exists
          ? (results[2].data()?['paystackPublicKey'] ??
                  results[2].data()?['publicKey'] ??
                  '')
              .toString()
          : '';

      if (mounted) {
        setState(() {
          _monetizationSettings = mergedMon;
          _creditCosts = mergedCosts;
          _paystackPublicKeyCtrl.text = payKey;
          for (final entry in mergedMon.entries) {
            _monControllers[entry.key]?.text = entry.value.toString();
          }
          for (final entry in mergedCosts.entries) {
            _costControllers.putIfAbsent(
              entry.key,
              () => TextEditingController(),
            ).text = entry.value.toString();
          }
        });
      }
    } catch (e) {
      debugPrint('[CreditsStudio] loadSettingsAndCosts error: $e');
    }
  }

  Future<void> _saveAllSettingsAndCosts() async {
    setState(() => _savingConfig = true);
    try {
      final monPayload = <String, dynamic>{};
      for (final entry in _monControllers.entries) {
        final v = int.tryParse(entry.value.text.trim());
        monPayload[entry.key] = (v != null && v >= 0)
            ? v
            : (_defaultMonetization[entry.key] ?? 0);
      }
      monPayload['updatedAt'] = FieldValue.serverTimestamp();

      final costPayload = <String, dynamic>{};
      for (final entry in _costControllers.entries) {
        final v = int.tryParse(entry.value.text.trim());
        costPayload[entry.key] = (v != null && v >= 0)
            ? v
            : (_defaultCreditCosts[entry.key] ?? 1);
      }

      final futures = <Future<void>>[
        _db
            .collection('app_config')
            .doc('monetization_settings')
            .set(monPayload, SetOptions(merge: true)),
        _db
            .collection('app_config')
            .doc('credit_costs')
            .set(costPayload, SetOptions(merge: true)),
      ];

      final pk = _paystackPublicKeyCtrl.text.trim();
      if (pk.isNotEmpty) {
        futures.add(
          _db.collection('config').doc('payment').set(
            {
              'paystackPublicKey': pk,
              'publicKey': pk,
              'updatedAt': FieldValue.serverTimestamp(),
            },
            SetOptions(merge: true),
          ),
        );
      }

      await Future.wait(futures);
      await _loadSettingsAndCosts();
      _showSnack('Registration bonuses, guardrails & credit costs saved.');
    } catch (e) {
      _showSnack('Could not save settings: $e', isError: true);
    } finally {
      if (mounted) setState(() => _savingConfig = false);
    }
  }

  void _showSnack(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).clearSnackBars();
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        behavior: SnackBarBehavior.floating,
        margin: const EdgeInsets.all(16),
        content: Text(message),
        backgroundColor: isError ? Colors.red.shade700 : Colors.green.shade700,
      ),
    );
  }

  Color _audienceColor(String audience) {
    switch (audience) {
      case 'student':
        return Colors.blue;
      case 'parent':
        return Colors.teal;
      case 'institution':
        return Colors.indigo;
      case 'sponsor':
        return Colors.amber.shade800;
      case 'addon':
        return Colors.purple;
      default:
        return Colors.blueGrey;
    }
  }

  Future<void> _seedRecommendedPlans() async {
    final templates = <Map<String, dynamic>>[
      {
        'name': 'Student Standard',
        'slug': 'student-standard-monthly',
        'audience': 'student',
        'tier_level': 1,
        'billing_cycle': 'monthly',
        'validity_days': 30,
        'price_ngn': 2500,
        'price': 2500,
        'currency': 'NGN',
        'credits': 350,
        'fair_use_unlimited_text': false,
        'seat_config': {'max_student_seats': 1, 'max_staff_seats': 1, 'allocation_mode': 'individual'},
        'quotas': {
          'monthly_ai_credits': 350,
          'pool_bonus_credits': 0,
          'monthly_voice_turns': 40,
          'daily_voice_turn_cap': 8,
          'monthly_hd_images': 10,
          'daily_hd_image_cap': 2,
          'daily_text_turn_fair_use': 120,
          'allow_credit_overage_for_voice': true,
          'allow_credit_overage_for_images': true,
        },
        'entitlements': {
          'ai_tutor_text': true,
          'ai_tutor_voice': true,
          'hd_visual_illustrations': true,
          'exam_prep_cbt': true,
          'theory_ai_grading': true,
          'study_planner': true,
          'career_advisor': true,
          'resume_studio_ai': true,
          'mock_interview': false,
          'curriculum_push': false,
          'weakness_exam_generator': false,
          'analytics_csv_export': false,
        },
        'display_features': [
          '350 AI Credits / month',
          '40 Multilingual Voice Tutor turns / month',
          '10 New HD Diagrams / month (cached diagrams free)',
          'Full Exam Prep, Theory Grading & Career Advisor',
        ],
        'is_popular': false,
        'is_public': true,
        'active': true,
        'sort_order': 10,
      },
      {
        'name': 'Scholar Pro',
        'slug': 'student-pro-monthly',
        'audience': 'student',
        'tier_level': 2,
        'billing_cycle': 'monthly',
        'validity_days': 30,
        'price_ngn': 6000,
        'price': 6000,
        'currency': 'NGN',
        'credits': 1500,
        'fair_use_unlimited_text': true,
        'is_unlimited': true,
        'seat_config': {'max_student_seats': 1, 'max_staff_seats': 1, 'allocation_mode': 'individual'},
        'quotas': {
          'monthly_ai_credits': 1500,
          'pool_bonus_credits': 0,
          'monthly_voice_turns': 150,
          'daily_voice_turn_cap': 20,
          'monthly_hd_images': 45,
          'daily_hd_image_cap': 5,
          'daily_text_turn_fair_use': 200,
          'allow_credit_overage_for_voice': true,
          'allow_credit_overage_for_images': true,
        },
        'entitlements': {
          'ai_tutor_text': true,
          'ai_tutor_voice': true,
          'hd_visual_illustrations': true,
          'exam_prep_cbt': true,
          'theory_ai_grading': true,
          'study_planner': true,
          'career_advisor': true,
          'resume_studio_ai': true,
          'mock_interview': true,
          'curriculum_push': false,
          'weakness_exam_generator': false,
          'analytics_csv_export': false,
        },
        'display_features': [
          'Fair-Use Unlimited Text AI Tutor & Exam Prep',
          '150 Multilingual Voice Tutor turns / month',
          '45 New HD Diagrams / month (cached diagrams free)',
          'Resume Studio AI Fine-Tune & Mock Interviews',
        ],
        'is_popular': true,
        'is_public': true,
        'active': true,
        'sort_order': 20,
      },
      {
        'name': 'Family Essential (Up to 2 Children)',
        'slug': 'parent-family-essential',
        'audience': 'parent',
        'tier_level': 1,
        'billing_cycle': 'monthly',
        'validity_days': 30,
        'price_ngn': 4500,
        'price': 4500,
        'currency': 'NGN',
        'credits': 350,
        'fair_use_unlimited_text': true,
        'seat_config': {'max_student_seats': 2, 'max_staff_seats': 1, 'allocation_mode': 'per_seat'},
        'quotas': {
          'monthly_ai_credits': 350,
          'pool_bonus_credits': 200,
          'monthly_voice_turns': 40,
          'daily_voice_turn_cap': 8,
          'monthly_hd_images': 10,
          'daily_hd_image_cap': 2,
          'daily_text_turn_fair_use': 150,
          'allow_credit_overage_for_voice': true,
          'allow_credit_overage_for_images': true,
        },
        'entitlements': {
          'ai_tutor_text': true,
          'ai_tutor_voice': true,
          'hd_visual_illustrations': true,
          'exam_prep_cbt': true,
          'theory_ai_grading': true,
          'study_planner': true,
          'career_advisor': true,
          'resume_studio_ai': true,
          'mock_interview': false,
          'curriculum_push': true,
          'weakness_exam_generator': true,
          'analytics_csv_export': false,
        },
        'display_features': [
          'Covers up to 2 children',
          'Fair-Use Text AI + 40 Voice turns / child / month',
          '10 HD Diagrams / child / month',
          'Family Curriculums, Exams & Weekly Guardrails',
        ],
        'is_popular': false,
        'is_public': true,
        'active': true,
        'sort_order': 30,
      },
      {
        'name': 'Family Plus (Up to 5 Children)',
        'slug': 'parent-family-plus',
        'audience': 'parent',
        'tier_level': 2,
        'billing_cycle': 'monthly',
        'validity_days': 30,
        'price_ngn': 9000,
        'price': 9000,
        'currency': 'NGN',
        'credits': 450,
        'fair_use_unlimited_text': true,
        'seat_config': {'max_student_seats': 5, 'max_staff_seats': 1, 'allocation_mode': 'per_seat'},
        'quotas': {
          'monthly_ai_credits': 450,
          'pool_bonus_credits': 500,
          'monthly_voice_turns': 50,
          'daily_voice_turn_cap': 10,
          'monthly_hd_images': 12,
          'daily_hd_image_cap': 3,
          'daily_text_turn_fair_use': 180,
          'allow_credit_overage_for_voice': true,
          'allow_credit_overage_for_images': true,
        },
        'entitlements': {
          'ai_tutor_text': true,
          'ai_tutor_voice': true,
          'hd_visual_illustrations': true,
          'exam_prep_cbt': true,
          'theory_ai_grading': true,
          'study_planner': true,
          'career_advisor': true,
          'resume_studio_ai': true,
          'mock_interview': true,
          'curriculum_push': true,
          'weakness_exam_generator': true,
          'analytics_csv_export': true,
        },
        'display_features': [
          'Covers up to 5 children',
          'Fair-Use Text AI + 50 Voice turns / child / month',
          '12 HD Diagrams / child / month',
          'AI Weakness Curriculums, Exams & Weekly Digest',
        ],
        'is_popular': true,
        'is_public': true,
        'active': true,
        'sort_order': 35,
      },
      {
        'name': 'School Starter (Up to 100 Students)',
        'slug': 'school-starter-termly',
        'audience': 'institution',
        'tier_level': 1,
        'billing_cycle': 'termly',
        'validity_days': 90,
        'price_ngn': 90000,
        'price': 90000,
        'currency': 'NGN',
        'credits': 200,
        'fair_use_unlimited_text': true,
        'seat_config': {'max_student_seats': 100, 'max_staff_seats': 5, 'allocation_mode': 'hybrid'},
        'quotas': {
          'monthly_ai_credits': 200,
          'pool_bonus_credits': 2000,
          'monthly_voice_turns': 20,
          'daily_voice_turn_cap': 6,
          'monthly_hd_images': 5,
          'daily_hd_image_cap': 2,
          'daily_text_turn_fair_use': 150,
          'allow_credit_overage_for_voice': true,
          'allow_credit_overage_for_images': true,
        },
        'entitlements': {
          'ai_tutor_text': true,
          'ai_tutor_voice': true,
          'hd_visual_illustrations': true,
          'exam_prep_cbt': true,
          'theory_ai_grading': true,
          'study_planner': true,
          'career_advisor': true,
          'resume_studio_ai': true,
          'mock_interview': false,
          'curriculum_push': true,
          'weakness_exam_generator': true,
          'analytics_csv_export': true,
        },
        'display_features': [
          'Up to 100 Student Seats & 5 Teachers (90-day term)',
          'Fair-Use Text Tutor + 20 Voice turns / student / month',
          '5 New HD Diagrams / student / month + 2,000 Pool Credits',
          'Classes, Subjects, AI Curriculums, Exams & CSV Reports',
        ],
        'is_popular': false,
        'is_public': true,
        'active': true,
        'sort_order': 40,
      },
      {
        'name': 'School Growth (Up to 350 Students)',
        'slug': 'school-growth-termly',
        'audience': 'institution',
        'tier_level': 2,
        'billing_cycle': 'termly',
        'validity_days': 90,
        'price_ngn': 260000,
        'price': 260000,
        'currency': 'NGN',
        'credits': 300,
        'fair_use_unlimited_text': true,
        'seat_config': {'max_student_seats': 350, 'max_staff_seats': 15, 'allocation_mode': 'hybrid'},
        'quotas': {
          'monthly_ai_credits': 300,
          'pool_bonus_credits': 7500,
          'monthly_voice_turns': 40,
          'daily_voice_turn_cap': 10,
          'monthly_hd_images': 10,
          'daily_hd_image_cap': 2,
          'daily_text_turn_fair_use': 180,
          'allow_credit_overage_for_voice': true,
          'allow_credit_overage_for_images': true,
        },
        'entitlements': {
          'ai_tutor_text': true,
          'ai_tutor_voice': true,
          'hd_visual_illustrations': true,
          'exam_prep_cbt': true,
          'theory_ai_grading': true,
          'study_planner': true,
          'career_advisor': true,
          'resume_studio_ai': true,
          'mock_interview': true,
          'curriculum_push': true,
          'weakness_exam_generator': true,
          'analytics_csv_export': true,
        },
        'display_features': [
          'Up to 350 Student Seats & 15 Teachers (90-day term)',
          'Fair-Use Text Tutor + 40 Voice turns / student / month',
          '10 New HD Diagrams / student / month + 7,500 Pool Credits',
          'Full AI Curriculums, Weakness Radar & Priority Support',
        ],
        'is_popular': true,
        'is_public': true,
        'active': true,
        'sort_order': 45,
      },
      {
        'name': 'Community Sponsor (25 Scholars)',
        'slug': 'sponsor-community-25',
        'audience': 'sponsor',
        'tier_level': 1,
        'billing_cycle': 'termly',
        'validity_days': 90,
        'price_ngn': 35000,
        'price': 35000,
        'currency': 'NGN',
        'credits': 250,
        'fair_use_unlimited_text': true,
        'seat_config': {'max_student_seats': 25, 'max_staff_seats': 1, 'allocation_mode': 'per_seat'},
        'quotas': {
          'monthly_ai_credits': 250,
          'pool_bonus_credits': 500,
          'monthly_voice_turns': 30,
          'daily_voice_turn_cap': 8,
          'monthly_hd_images': 8,
          'daily_hd_image_cap': 2,
          'daily_text_turn_fair_use': 150,
          'allow_credit_overage_for_voice': true,
          'allow_credit_overage_for_images': true,
        },
        'entitlements': {
          'ai_tutor_text': true,
          'ai_tutor_voice': true,
          'hd_visual_illustrations': true,
          'exam_prep_cbt': true,
          'theory_ai_grading': true,
          'study_planner': true,
          'career_advisor': true,
          'resume_studio_ai': true,
          'mock_interview': false,
          'curriculum_push': true,
          'weakness_exam_generator': true,
          'analytics_csv_export': true,
        },
        'display_features': [
          'Sponsor up to 25 scholars for 90 days',
          'Self-generate Branded Cohort Claim Codes',
          '30 Voice turns & 8 HD Diagrams / scholar / month',
          'Live Beneficiary Impact & Readiness Dashboard',
        ],
        'is_popular': false,
        'is_public': true,
        'active': true,
        'sort_order': 50,
      },
      {
        'name': 'Impact Cohort (100 Scholars)',
        'slug': 'sponsor-impact-100',
        'audience': 'sponsor',
        'tier_level': 2,
        'billing_cycle': 'termly',
        'validity_days': 90,
        'price_ngn': 120000,
        'price': 120000,
        'currency': 'NGN',
        'credits': 350,
        'fair_use_unlimited_text': true,
        'seat_config': {'max_student_seats': 100, 'max_staff_seats': 3, 'allocation_mode': 'per_seat'},
        'quotas': {
          'monthly_ai_credits': 350,
          'pool_bonus_credits': 2000,
          'monthly_voice_turns': 50,
          'daily_voice_turn_cap': 10,
          'monthly_hd_images': 12,
          'daily_hd_image_cap': 3,
          'daily_text_turn_fair_use': 180,
          'allow_credit_overage_for_voice': true,
          'allow_credit_overage_for_images': true,
        },
        'entitlements': {
          'ai_tutor_text': true,
          'ai_tutor_voice': true,
          'hd_visual_illustrations': true,
          'exam_prep_cbt': true,
          'theory_ai_grading': true,
          'study_planner': true,
          'career_advisor': true,
          'resume_studio_ai': true,
          'mock_interview': true,
          'curriculum_push': true,
          'weakness_exam_generator': true,
          'analytics_csv_export': true,
        },
        'display_features': [
          'Sponsor up to 100 scholars for 90 days',
          'Unlimited Cohort Claim Codes up to seat limit',
          '50 Voice turns & 12 HD Diagrams / scholar / month',
          'AI Cohort Curriculums, Exams & Donor Reports',
        ],
        'is_popular': true,
        'is_public': true,
        'active': true,
        'sort_order': 55,
      },
      {
        'name': 'Voice & Visual Boost Pack',
        'slug': 'addon-voice-visual-boost',
        'audience': 'addon',
        'tier_level': 1,
        'billing_cycle': 'one_time',
        'validity_days': 180,
        'price_ngn': 2000,
        'price': 2000,
        'currency': 'NGN',
        'credits': 150,
        'fair_use_unlimited_text': false,
        'addon_grants': {
          'credits': 150,
          'voice_turns': 60,
          'hd_images': 20,
          'extra_seats': 0,
        },
        'display_features': [
          '+60 Voice Tutor Turns',
          '+20 New HD Visual Diagrams',
          '+150 Bonus AI Credits',
        ],
        'is_popular': true,
        'is_public': true,
        'active': true,
        'sort_order': 80,
      },
    ];

    try {
      final batch = _db.batch();
      for (final tpl in templates) {
        final docId = tpl['slug'] as String;
        batch.set(
          _db.collection('subscription_plans').doc(docId),
          {
            ...tpl,
            'created_at': FieldValue.serverTimestamp(),
            'updated_at': FieldValue.serverTimestamp(),
          },
          SetOptions(merge: true),
        );
      }
      await batch.commit();
      await _loadPlans();
      _showSnack('Seeded ${templates.length} starter subscription plans.');
    } catch (e) {
      _showSnack('Could not seed plans: $e', isError: true);
    }
  }

  Future<void> _togglePlanActive(Map<String, dynamic> plan, bool nextActive) async {
    try {
      await _db.collection('subscription_plans').doc(plan['id']).update({
        'active': nextActive,
        'updated_at': FieldValue.serverTimestamp(),
      });
      await _loadPlans();
      _showSnack(nextActive ? 'Plan published' : 'Plan archived');
    } catch (e) {
      _showSnack('Could not update plan: $e', isError: true);
    }
  }

  Future<void> _deletePlan(Map<String, dynamic> plan) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Subscription Plan?'),
        content: Text(
          'Delete "${plan['name']}"? Existing subscribers keep their frozen snapshot, '
          'and this plan will no longer appear at checkout.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red.shade700),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirm != true) return;
    try {
      await _db.collection('subscription_plans').doc(plan['id']).delete();
      await _loadPlans();
      _showSnack('Deleted "${plan['name']}"');
    } catch (e) {
      _showSnack('Could not delete plan: $e', isError: true);
    }
  }

  Future<void> _deleteCode(Map<String, dynamic> code) async {
    final codeId = code['id']?.toString() ?? '';
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Code?'),
        content: Text('Permanently delete sponsor/promo code "$codeId"?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red.shade700),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirm != true) return;
    try {
      await _db.collection('sponsor_codes').doc(codeId).delete();
      await _loadCodes();
      _showSnack('Deleted code $codeId');
    } catch (e) {
      _showSnack('Could not delete code: $e', isError: true);
    }
  }

  void _resetConfigToDefaults() {
    setState(() {
      for (final entry in _defaultMonetization.entries) {
        _monControllers[entry.key]?.text = entry.value.toString();
      }
      for (final entry in _defaultCreditCosts.entries) {
        _costControllers[entry.key]?.text = entry.value.toString();
      }
    });
    _showSnack('Loaded recommended defaults — click Save All Config to apply.');
  }

  Future<void> _toggleCodeActive(Map<String, dynamic> code, bool nextActive) async {
    try {
      await _db.collection('sponsor_codes').doc(code['id']).update({
        'active': nextActive,
        'updated_at': FieldValue.serverTimestamp(),
      });
      await _loadCodes();
    } catch (e) {
      _showSnack('Could not update code: $e', isError: true);
    }
  }

  Future<void> _lookupUserByEmail() async {
    final email = _lookupEmailCtrl.text.trim().toLowerCase();
    if (email.isEmpty) return;
    setState(() {
      _lookingUpUser = true;
      _lookedUpUser = null;
      _lookedUpParentLinks = [];
    });
    try {
      final snap = await _db
          .collection('users')
          .where('email', isEqualTo: email)
          .limit(1)
          .get();
      if (snap.docs.isEmpty) {
        _showSnack('No user found with email $email', isError: true);
      } else {
        final docSnap = snap.docs.first;
        final userMap = <String, dynamic>{'id': docSnap.id, ...docSnap.data()};
        final linksSnap = await _db
            .collection('parent_child_links')
            .where('childUid', isEqualTo: docSnap.id)
            .where('status', isEqualTo: 'active')
            .get();
        if (mounted) {
          setState(() {
            _lookedUpUser = userMap;
            _lookedUpParentLinks = linksSnap.docs
                .map((d) => <String, dynamic>{'id': d.id, ...d.data()})
                .toList();
          });
        }
      }
    } catch (e) {
      _showSnack('Lookup failed: $e', isError: true);
    } finally {
      if (mounted) setState(() => _lookingUpUser = false);
    }
  }

  Future<void> _submitWalletAdjustment() async {
    if (_lookedUpUser == null) return;
    final cDelta = int.tryParse(_adjustCreditsCtrl.text.trim()) ?? 0;
    final vDelta = int.tryParse(_adjustVoiceCtrl.text.trim()) ?? 0;
    final iDelta = int.tryParse(_adjustImagesCtrl.text.trim()) ?? 0;
    if (cDelta == 0 && vDelta == 0 && iDelta == 0) {
      _showSnack('Enter at least one non-zero credit, voice, or image adjustment.', isError: true);
      return;
    }

    setState(() => _adjustingWallet = true);
    try {
      final fn = _functions.httpsCallable('adjustUserWalletAdmin');
      await fn.call({
        'targetUid': _lookedUpUser!['id'],
        'creditsDelta': cDelta,
        'voiceTurnsDelta': vDelta,
        'hdImagesDelta': iDelta,
        'reason': _adjustReasonCtrl.text.trim().isEmpty
            ? 'Admin manual wallet adjustment'
            : _adjustReasonCtrl.text.trim(),
      });
      _adjustCreditsCtrl.clear();
      _adjustVoiceCtrl.clear();
      _adjustImagesCtrl.clear();
      _adjustReasonCtrl.clear();
      await _lookupUserByEmail();
      _showSnack('Wallet adjusted successfully.');
    } catch (e) {
      _showSnack('Adjustment failed: $e', isError: true);
    } finally {
      if (mounted) setState(() => _adjustingWallet = false);
    }
  }

  void _showPlanDialog([Map<String, dynamic>? existing, bool cloneMode = false]) {
    final isEdit = existing != null && !cloneMode;
    final rawSeat = (existing?['seat_config'] as Map<String, dynamic>?) ?? {};
    final rawQuotas = (existing?['quotas'] as Map<String, dynamic>?) ?? {};
    final rawAddon = (existing?['addon_grants'] as Map<String, dynamic>?) ?? {};
    final rawEnt = (existing?['entitlements'] as Map<String, dynamic>?) ?? {};

    final nameCtrl = TextEditingController(
      text: cloneMode ? '${existing?['name'] ?? ''} (Copy)' : (existing?['name'] ?? ''),
    );
    final descCtrl = TextEditingController(text: existing?['description'] ?? '');
    final priceCtrl = TextEditingController(
      text: (existing?['price_ngn'] ?? existing?['price'] ?? '').toString(),
    );
    final validityCtrl = TextEditingController(
      text: (existing?['validity_days'] ?? 30).toString(),
    );
    final paystackCodeCtrl = TextEditingController(
      text: existing?['paystack_plan_code'] ?? '',
    );
    final sortOrderCtrl = TextEditingController(
      text: (existing?['sort_order'] ?? 50).toString(),
    );

    String audience = (existing?['audience'] ?? 'student').toString();
    String billingCycle = (existing?['billing_cycle'] ?? 'monthly').toString();
    int tierLevel = (existing?['tier_level'] as num?)?.toInt() ?? 1;
    String allocationMode = (rawSeat['allocation_mode'] ?? 'per_seat').toString();

    final maxSeatsCtrl = TextEditingController(
      text: (rawSeat['max_student_seats'] ?? existing?['seat_allowance'] ?? 1).toString(),
    );
    final maxStaffCtrl = TextEditingController(
      text: (rawSeat['max_staff_seats'] ?? 5).toString(),
    );
    final monthlyCreditsCtrl = TextEditingController(
      text: (rawQuotas['monthly_ai_credits'] ?? existing?['credits'] ?? 300).toString(),
    );
    final poolCreditsCtrl = TextEditingController(
      text: (rawQuotas['pool_bonus_credits'] ?? 0).toString(),
    );
    final monthlyVoiceCtrl = TextEditingController(
      text: (rawQuotas['monthly_voice_turns'] ?? 40).toString(),
    );
    final dailyVoiceCtrl = TextEditingController(
      text: (rawQuotas['daily_voice_turn_cap'] ?? 10).toString(),
    );
    final monthlyImagesCtrl = TextEditingController(
      text: (rawQuotas['monthly_hd_images'] ?? 10).toString(),
    );
    final dailyImagesCtrl = TextEditingController(
      text: (rawQuotas['daily_hd_image_cap'] ?? 2).toString(),
    );
    final dailyTextCapCtrl = TextEditingController(
      text: (rawQuotas['daily_text_turn_fair_use'] ?? 150).toString(),
    );

    final addonCreditsCtrl = TextEditingController(
      text: (rawAddon['credits'] ?? 150).toString(),
    );
    final addonVoiceCtrl = TextEditingController(
      text: (rawAddon['voice_turns'] ?? 60).toString(),
    );
    final addonImagesCtrl = TextEditingController(
      text: (rawAddon['hd_images'] ?? 20).toString(),
    );
    final addonSeatsCtrl = TextEditingController(
      text: (rawAddon['extra_seats'] ?? 0).toString(),
    );

    bool fairUseUnlimitedText = existing?['fair_use_unlimited_text'] == true;
    bool allowVoiceOverage = rawQuotas['allow_credit_overage_for_voice'] != false;
    bool allowImageOverage = rawQuotas['allow_credit_overage_for_images'] != false;
    bool isPopular = existing?['is_popular'] == true;
    bool isPublic = existing?['is_public'] != false;
    bool isActive = existing?['active'] != false;

    final entitlements = <String, bool>{
      for (final k in _entitlementMeta.keys) k: rawEnt[k] == true,
    };
    if (existing == null) {
      entitlements['ai_tutor_text'] = true;
      entitlements['ai_tutor_voice'] = true;
      entitlements['hd_visual_illustrations'] = true;
      entitlements['exam_prep_cbt'] = true;
      entitlements['theory_ai_grading'] = true;
      entitlements['study_planner'] = true;
    }

    final displayFeatures = List<String>.from(
      (existing?['display_features'] as List<dynamic>?)?.map((e) => e.toString()) ??
          (existing?['features'] as List<dynamic>?)?.map((e) => e.toString()) ??
          [],
    );
    final bulletCtrl = TextEditingController();

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text(isEdit
              ? 'Edit Subscription Plan'
              : cloneMode
                  ? 'Clone Subscription Plan'
                  : 'Create Subscription Plan'),
          content: SizedBox(
            width: 600,
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    controller: nameCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Plan Name *',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: audience,
                          decoration: const InputDecoration(
                            labelText: 'Audience',
                            border: OutlineInputBorder(),
                          ),
                          items: const [
                            DropdownMenuItem(value: 'student', child: Text('Student')),
                            DropdownMenuItem(value: 'parent', child: Text('Parent / Family')),
                            DropdownMenuItem(value: 'institution', child: Text('School / Institution')),
                            DropdownMenuItem(value: 'sponsor', child: Text('Sponsor / Foundation')),
                            DropdownMenuItem(value: 'addon', child: Text('Add-On Pack')),
                          ],
                          onChanged: (v) {
                            if (v == null) return;
                            setDialogState(() {
                              audience = v;
                              if (v == 'addon') billingCycle = 'one_time';
                              if (v == 'institution' || v == 'sponsor') {
                                billingCycle = 'termly';
                                validityCtrl.text = '90';
                              }
                            });
                          },
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: billingCycle,
                          decoration: const InputDecoration(
                            labelText: 'Billing Cycle',
                            border: OutlineInputBorder(),
                          ),
                          items: const [
                            DropdownMenuItem(value: 'free', child: Text('Free')),
                            DropdownMenuItem(value: 'monthly', child: Text('Monthly (30d)')),
                            DropdownMenuItem(value: 'termly', child: Text('Termly (90d)')),
                            DropdownMenuItem(value: 'annual', child: Text('Annual (365d)')),
                            DropdownMenuItem(value: 'one_time', child: Text('One-Time')),
                          ],
                          onChanged: (v) {
                            if (v == null) return;
                            setDialogState(() {
                              billingCycle = v;
                              if (v == 'monthly') validityCtrl.text = '30';
                              if (v == 'termly') validityCtrl.text = '90';
                              if (v == 'annual') validityCtrl.text = '365';
                            });
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: priceCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Price (NGN ₦)',
                            border: OutlineInputBorder(),
                          ),
                          keyboardType: TextInputType.number,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: validityCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Validity (Days)',
                            border: OutlineInputBorder(),
                          ),
                          keyboardType: TextInputType.number,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: DropdownButtonFormField<int>(
                          initialValue: tierLevel,
                          decoration: const InputDecoration(
                            labelText: 'Tier Level',
                            border: OutlineInputBorder(),
                          ),
                          items: const [
                            DropdownMenuItem(value: 0, child: Text('0 · Free')),
                            DropdownMenuItem(value: 1, child: Text('1 · Standard')),
                            DropdownMenuItem(value: 2, child: Text('2 · Pro')),
                            DropdownMenuItem(value: 3, child: Text('3 · Enterprise')),
                          ],
                          onChanged: (v) => setDialogState(() => tierLevel = v ?? 1),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        flex: 2,
                        child: TextField(
                          controller: paystackCodeCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Paystack Plan Code (Optional)',
                            border: OutlineInputBorder(),
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: sortOrderCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Sort Order',
                            border: OutlineInputBorder(),
                          ),
                          keyboardType: TextInputType.number,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: descCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Summary',
                      border: OutlineInputBorder(),
                    ),
                    maxLines: 2,
                  ),
                  if (audience != 'addon') ...[
                    const Divider(height: 28),
                    const Text('Seat Capacity & Allocation',
                        style: TextStyle(fontWeight: FontWeight.bold)),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: maxSeatsCtrl,
                            decoration: InputDecoration(
                              labelText: audience == 'parent'
                                  ? 'Max Children'
                                  : audience == 'sponsor'
                                      ? 'Max Beneficiaries'
                                      : 'Max Student Seats',
                              border: const OutlineInputBorder(),
                            ),
                            keyboardType: TextInputType.number,
                          ),
                        ),
                        if (audience == 'institution') ...[
                          const SizedBox(width: 10),
                          Expanded(
                            child: TextField(
                              controller: maxStaffCtrl,
                              decoration: const InputDecoration(
                                labelText: 'Max Staff Seats',
                                border: OutlineInputBorder(),
                              ),
                              keyboardType: TextInputType.number,
                            ),
                          ),
                        ],
                        const SizedBox(width: 10),
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            initialValue: allocationMode,
                            decoration: const InputDecoration(
                              labelText: 'Allocation Mode',
                              border: OutlineInputBorder(),
                            ),
                            items: const [
                              DropdownMenuItem(value: 'per_seat', child: Text('Per-Seat Flat')),
                              DropdownMenuItem(value: 'hybrid', child: Text('Hybrid')),
                              DropdownMenuItem(value: 'shared_pool', child: Text('Shared Pool')),
                              DropdownMenuItem(value: 'individual', child: Text('Individual')),
                            ],
                            onChanged: (v) =>
                                setDialogState(() => allocationMode = v ?? 'per_seat'),
                          ),
                        ),
                      ],
                    ),
                    const Divider(height: 28),
                    const Text('AI Credits, Voice Tutor & HD Image Quotas',
                        style: TextStyle(fontWeight: FontWeight.bold)),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: const Text('Fair-Use Unlimited Text AI Tutor & CBT'),
                      value: fairUseUnlimitedText,
                      onChanged: (v) => setDialogState(() => fairUseUnlimitedText = v),
                    ),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: monthlyCreditsCtrl,
                            decoration: const InputDecoration(
                              labelText: 'AI Credits / Month',
                              border: OutlineInputBorder(),
                            ),
                            keyboardType: TextInputType.number,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: poolCreditsCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Org Bonus Pool',
                              border: OutlineInputBorder(),
                            ),
                            keyboardType: TextInputType.number,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: dailyTextCapCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Daily Text Fair-Use',
                              border: OutlineInputBorder(),
                            ),
                            keyboardType: TextInputType.number,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: monthlyVoiceCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Voice Turns / Month',
                              border: OutlineInputBorder(),
                            ),
                            keyboardType: TextInputType.number,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: dailyVoiceCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Daily Voice Cap',
                              border: OutlineInputBorder(),
                            ),
                            keyboardType: TextInputType.number,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: monthlyImagesCtrl,
                            decoration: const InputDecoration(
                              labelText: 'New HD Images / Month',
                              border: OutlineInputBorder(),
                            ),
                            keyboardType: TextInputType.number,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: dailyImagesCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Daily Image Limit / User',
                              helperText: '0 = Unlimited per day',
                              border: OutlineInputBorder(),
                            ),
                            keyboardType: TextInputType.number,
                          ),
                        ),
                      ],
                    ),
                    CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      dense: true,
                      title: const Text('Allow AI Credit overage after monthly Voice quota'),
                      value: allowVoiceOverage,
                      onChanged: (v) => setDialogState(() => allowVoiceOverage = v ?? true),
                    ),
                    CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      dense: true,
                      title: const Text('Allow AI Credit overage after monthly HD Image quota'),
                      value: allowImageOverage,
                      onChanged: (v) => setDialogState(() => allowImageOverage = v ?? true),
                    ),
                    const Divider(height: 28),
                    const Text('Enforceable Feature Entitlements',
                        style: TextStyle(fontWeight: FontWeight.bold)),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: _entitlementMeta.entries.map((entry) {
                        final selected = entitlements[entry.key] == true;
                        return FilterChip(
                          label: Text(entry.value, style: const TextStyle(fontSize: 12)),
                          selected: selected,
                          onSelected: (v) =>
                              setDialogState(() => entitlements[entry.key] = v),
                        );
                      }).toList(),
                    ),
                  ] else ...[
                    const Divider(height: 28),
                    const Text('One-Time Add-On Grants',
                        style: TextStyle(fontWeight: FontWeight.bold)),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: addonCreditsCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Bonus AI Credits',
                              border: OutlineInputBorder(),
                            ),
                            keyboardType: TextInputType.number,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: addonVoiceCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Bonus Voice Turns',
                              border: OutlineInputBorder(),
                            ),
                            keyboardType: TextInputType.number,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: addonImagesCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Bonus HD Images',
                              border: OutlineInputBorder(),
                            ),
                            keyboardType: TextInputType.number,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: addonSeatsCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Extra Seats',
                              border: OutlineInputBorder(),
                            ),
                            keyboardType: TextInputType.number,
                          ),
                        ),
                      ],
                    ),
                  ],
                  const Divider(height: 28),
                  const Text('Display Feature Bullets',
                      style: TextStyle(fontWeight: FontWeight.bold)),
                  const SizedBox(height: 6),
                  ...displayFeatures.asMap().entries.map(
                        (e) => ListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          leading: const Icon(Icons.check_circle, color: Colors.green, size: 18),
                          title: Text(e.value, style: const TextStyle(fontSize: 13)),
                          trailing: IconButton(
                            icon: const Icon(Icons.close, size: 18),
                            onPressed: () =>
                                setDialogState(() => displayFeatures.removeAt(e.key)),
                          ),
                        ),
                      ),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: bulletCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Add bullet point',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      IconButton.filledTonal(
                        icon: const Icon(Icons.add),
                        onPressed: () {
                          if (bulletCtrl.text.trim().isNotEmpty) {
                            setDialogState(() {
                              displayFeatures.add(bulletCtrl.text.trim());
                              bulletCtrl.clear();
                            });
                          }
                        },
                      ),
                    ],
                  ),
                  const Divider(height: 24),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Active (Available for Purchase)'),
                    value: isActive,
                    onChanged: (v) => setDialogState(() => isActive = v),
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Publicly Visible'),
                    value: isPublic,
                    onChanged: (v) => setDialogState(() => isPublic = v),
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Highlight as Most Popular'),
                    value: isPopular,
                    onChanged: (v) => setDialogState(() => isPopular = v),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            FilledButton(
              onPressed: () async {
                final planName = nameCtrl.text.trim();
                if (planName.isEmpty) {
                  _showSnack('Plan name is required', isError: true);
                  return;
                }
                final priceVal = int.tryParse(priceCtrl.text.trim()) ?? 0;
                final validityVal = int.tryParse(validityCtrl.text.trim()) ?? 30;
                final slug = planName
                    .toLowerCase()
                    .replaceAll(RegExp(r'[^a-z0-9]+'), '-')
                    .replaceAll(RegExp(r'^-|-$'), '');

                final payload = <String, dynamic>{
                  'name': planName,
                  'slug': slug,
                  'description': descCtrl.text.trim(),
                  'audience': audience,
                  'tier_level': tierLevel,
                  'billing_cycle': billingCycle,
                  'validity_days': validityVal,
                  'price_ngn': priceVal,
                  'price': priceVal,
                  'currency': 'NGN',
                  'paystack_plan_code': paystackCodeCtrl.text.trim(),
                  'sort_order': int.tryParse(sortOrderCtrl.text.trim()) ?? 50,
                  'fair_use_unlimited_text': fairUseUnlimitedText,
                  'is_unlimited': fairUseUnlimitedText && audience == 'student',
                  'seat_config': {
                    'max_student_seats': int.tryParse(maxSeatsCtrl.text.trim()) ?? 1,
                    'max_staff_seats': int.tryParse(maxStaffCtrl.text.trim()) ?? 5,
                    'allocation_mode': allocationMode,
                  },
                  'quotas': {
                    'monthly_ai_credits': int.tryParse(monthlyCreditsCtrl.text.trim()) ?? 0,
                    'pool_bonus_credits': int.tryParse(poolCreditsCtrl.text.trim()) ?? 0,
                    'monthly_voice_turns': int.tryParse(monthlyVoiceCtrl.text.trim()) ?? 0,
                    'daily_voice_turn_cap': int.tryParse(dailyVoiceCtrl.text.trim()) ?? 0,
                    'monthly_hd_images': int.tryParse(monthlyImagesCtrl.text.trim()) ?? 0,
                    'daily_hd_image_cap': int.tryParse(dailyImagesCtrl.text.trim()) ?? 0,
                    'daily_text_turn_fair_use': int.tryParse(dailyTextCapCtrl.text.trim()) ?? 150,
                    'allow_credit_overage_for_voice': allowVoiceOverage,
                    'allow_credit_overage_for_images': allowImageOverage,
                  },
                  'addon_grants': {
                    'credits': int.tryParse(addonCreditsCtrl.text.trim()) ?? 0,
                    'voice_turns': int.tryParse(addonVoiceCtrl.text.trim()) ?? 0,
                    'hd_images': int.tryParse(addonImagesCtrl.text.trim()) ?? 0,
                    'extra_seats': int.tryParse(addonSeatsCtrl.text.trim()) ?? 0,
                  },
                  'entitlements': entitlements,
                  'display_features': displayFeatures,
                  'features': displayFeatures,
                  'credits': audience == 'addon'
                      ? (int.tryParse(addonCreditsCtrl.text.trim()) ?? 0)
                      : (int.tryParse(monthlyCreditsCtrl.text.trim()) ?? 0),
                  'is_popular': isPopular,
                  'is_public': isPublic,
                  'active': isActive,
                  if (!isEdit) 'created_at': FieldValue.serverTimestamp(),
                  'updated_at': FieldValue.serverTimestamp(),
                };

                try {
                  if (isEdit) {
                    await _db
                        .collection('subscription_plans')
                        .doc(existing['id'])
                        .update(payload);
                  } else {
                    await _db.collection('subscription_plans').add(payload);
                  }
                  if (ctx.mounted) Navigator.pop(ctx);
                  await _loadPlans();
                  _showSnack(isEdit ? 'Plan updated' : 'Plan created');
                } catch (e) {
                  _showSnack('Failed to save plan: $e', isError: true);
                }
              },
              child: Text(isEdit ? 'Save Changes' : 'Create Plan'),
            ),
          ],
        ),
      ),
    );
  }

  void _showCodeDialog([Map<String, dynamic>? existing]) {
    final isEdit = existing != null;
    final codeCtrl = TextEditingController(text: existing?['id'] ?? '');
    String codeType = (existing?['code_type'] ?? 'sponsored_seat').toString();
    final sponsorNameCtrl = TextEditingController(text: existing?['sponsor_name'] ?? '');
    final sponsorEmailCtrl = TextEditingController(text: existing?['sponsor_email'] ?? '');
    final creditsCtrl = TextEditingController(text: (existing?['credits'] ?? 250).toString());
    final voiceCtrl = TextEditingController(text: (existing?['voice_turns'] ?? 30).toString());
    final imagesCtrl = TextEditingController(text: (existing?['hd_images'] ?? 8).toString());
    final discountCtrl = TextEditingController(
      text: (existing?['discount_percent'] ?? 15).toString(),
    );
    final seatValidityCtrl = TextEditingController(
      text: (existing?['seat_validity_days'] ?? 90).toString(),
    );
    final maxUsesCtrl = TextEditingController(text: (existing?['max_uses'] ?? 50).toString());
    final descCtrl = TextEditingController(text: existing?['description'] ?? '');
    DateTime? expiryDate = (existing?['expiry_date'] as Timestamp?)?.toDate();
    bool isActive = existing?['active'] != false;

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text(isEdit ? 'Edit Sponsor / Promo Code' : 'New Sponsor / Promo Code'),
          content: SizedBox(
            width: 480,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    controller: codeCtrl,
                    enabled: !isEdit,
                    textCapitalization: TextCapitalization.characters,
                    decoration: const InputDecoration(
                      labelText: 'Code *',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: codeType,
                    decoration: const InputDecoration(
                      labelText: 'Code Type',
                      border: OutlineInputBorder(),
                    ),
                    items: const [
                      DropdownMenuItem(value: 'sponsored_seat', child: Text('Sponsored Cohort Seat')),
                      DropdownMenuItem(value: 'credit_voucher', child: Text('Credit / Voice Voucher')),
                      DropdownMenuItem(value: 'promo_discount', child: Text('Checkout Promo Discount (%)')),
                    ],
                    onChanged: (v) => setDialogState(() => codeType = v ?? 'sponsored_seat'),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: sponsorNameCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Sponsor / Campaign Name',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: sponsorEmailCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Sponsor Account Email (Links to Sponsor Portal)',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: maxUsesCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Max Uses / Seats',
                            border: OutlineInputBorder(),
                          ),
                          keyboardType: TextInputType.number,
                        ),
                      ),
                      const SizedBox(width: 10),
                      if (codeType == 'promo_discount')
                        Expanded(
                          child: TextField(
                            controller: discountCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Discount (%)',
                              border: OutlineInputBorder(),
                            ),
                            keyboardType: TextInputType.number,
                          ),
                        )
                      else
                        Expanded(
                          child: TextField(
                            controller: creditsCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Credits per Use',
                              border: OutlineInputBorder(),
                            ),
                            keyboardType: TextInputType.number,
                          ),
                        ),
                    ],
                  ),
                  if (codeType != 'promo_discount') ...[
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: voiceCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Voice Turns',
                              border: OutlineInputBorder(),
                            ),
                            keyboardType: TextInputType.number,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: imagesCtrl,
                            decoration: const InputDecoration(
                              labelText: 'HD Images',
                              border: OutlineInputBorder(),
                            ),
                            keyboardType: TextInputType.number,
                          ),
                        ),
                        if (codeType == 'sponsored_seat') ...[
                          const SizedBox(width: 10),
                          Expanded(
                            child: TextField(
                              controller: seatValidityCtrl,
                              decoration: const InputDecoration(
                                labelText: 'Seat Days',
                                border: OutlineInputBorder(),
                              ),
                              keyboardType: TextInputType.number,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ],
                  const SizedBox(height: 12),
                  TextField(
                    controller: descCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Internal Note',
                      border: OutlineInputBorder(),
                    ),
                    maxLines: 2,
                  ),
                  const SizedBox(height: 8),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Code Expiry Date'),
                    subtitle: Text(expiryDate != null
                        ? DateFormat('MMM d, y').format(expiryDate!)
                        : 'No expiry'),
                    trailing: const Icon(Icons.calendar_today),
                    onTap: () async {
                      final picked = await showDatePicker(
                        context: ctx,
                        initialDate: expiryDate ?? DateTime.now().add(const Duration(days: 90)),
                        firstDate: DateTime.now(),
                        lastDate: DateTime.now().add(const Duration(days: 730)),
                      );
                      if (picked != null) setDialogState(() => expiryDate = picked);
                    },
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Active'),
                    value: isActive,
                    onChanged: (v) => setDialogState(() => isActive = v),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            FilledButton(
              onPressed: () async {
                final codeId = codeCtrl.text.trim().toUpperCase();
                if (codeId.isEmpty) {
                  _showSnack('Code is required', isError: true);
                  return;
                }

                String? sponsorId = existing?['sponsorId'] as String?;
                final emailLookup = sponsorEmailCtrl.text.trim().toLowerCase();
                if (emailLookup.isNotEmpty) {
                  final uSnap = await _db
                      .collection('users')
                      .where('email', isEqualTo: emailLookup)
                      .limit(1)
                      .get();
                  if (uSnap.docs.isNotEmpty) {
                    sponsorId = uSnap.docs.first.id;
                  }
                }

                final payload = <String, dynamic>{
                  'code_type': codeType,
                  'sponsor_name': sponsorNameCtrl.text.trim(),
                  'sponsor_email': emailLookup,
                  if (sponsorId != null && sponsorId.isNotEmpty) 'sponsorId': sponsorId,
                  'credits': int.tryParse(creditsCtrl.text.trim()) ?? 0,
                  'voice_turns': int.tryParse(voiceCtrl.text.trim()) ?? 0,
                  'hd_images': int.tryParse(imagesCtrl.text.trim()) ?? 0,
                  'discount_percent': int.tryParse(discountCtrl.text.trim()) ?? 0,
                  'seat_validity_days': int.tryParse(seatValidityCtrl.text.trim()) ?? 90,
                  'max_uses': int.tryParse(maxUsesCtrl.text.trim()) ?? 50,
                  'description': descCtrl.text.trim(),
                  'used_count': existing?['used_count'] ?? 0,
                  'active': isActive,
                  if (expiryDate != null) 'expiry_date': Timestamp.fromDate(expiryDate!),
                  if (!isEdit) 'created_at': FieldValue.serverTimestamp(),
                  'updated_at': FieldValue.serverTimestamp(),
                };

                try {
                  await _db
                      .collection('sponsor_codes')
                      .doc(codeId)
                      .set(payload, SetOptions(merge: true));
                  if (ctx.mounted) Navigator.pop(ctx);
                  await _loadCodes();
                  _showSnack('Code $codeId saved');
                } catch (e) {
                  _showSnack('Error saving code: $e', isError: true);
                }
              },
              child: Text(isEdit ? 'Update Code' : 'Create Code'),
            ),
          ],
        ),
      ),
    );
  }

  void _showManualGrantDialog([String prefillEmail = '']) {
    if (_plans.isEmpty) {
      _showSnack('Create at least one subscription plan first.', isError: true);
      return;
    }
    final emailCtrl = TextEditingController(text: prefillEmail);
    final customSeatsCtrl = TextEditingController();
    final customDaysCtrl = TextEditingController();
    final noteCtrl = TextEditingController();
    String selectedPlanId = _plans.first['id'] as String;
    bool submitting = false;

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Grant / Extend Subscription'),
          content: SizedBox(
            width: 460,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    controller: emailCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Account Email *',
                      border: OutlineInputBorder(),
                    ),
                    keyboardType: TextInputType.emailAddress,
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: selectedPlanId,
                    isExpanded: true,
                    decoration: const InputDecoration(
                      labelText: 'Subscription Plan *',
                      border: OutlineInputBorder(),
                    ),
                    items: _plans
                        .map((p) => DropdownMenuItem<String>(
                              value: p['id'] as String,
                              child: Text(
                                '${p['name']} (${_audienceLabels[p['audience']] ?? p['audience']})',
                                overflow: TextOverflow.ellipsis,
                              ),
                            ))
                        .toList(),
                    onChanged: (v) {
                      if (v != null) setDialogState(() => selectedPlanId = v);
                    },
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: customSeatsCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Seat Override (Optional)',
                            border: OutlineInputBorder(),
                          ),
                          keyboardType: TextInputType.number,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: customDaysCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Validity Days (Optional)',
                            border: OutlineInputBorder(),
                          ),
                          keyboardType: TextInputType.number,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: noteCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Invoice / Reference Note',
                      border: OutlineInputBorder(),
                    ),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: submitting ? null : () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: submitting
                  ? null
                  : () async {
                      if (emailCtrl.text.trim().isEmpty) {
                        _showSnack('Enter account email', isError: true);
                        return;
                      }
                      setDialogState(() => submitting = true);
                      try {
                        final fn = _functions.httpsCallable('grantAdminSubscription');
                        await fn.call({
                          'targetEmail': emailCtrl.text.trim(),
                          'planId': selectedPlanId,
                          if (customSeatsCtrl.text.trim().isNotEmpty)
                            'customSeats': int.tryParse(customSeatsCtrl.text.trim()),
                          if (customDaysCtrl.text.trim().isNotEmpty)
                            'customValidityDays': int.tryParse(customDaysCtrl.text.trim()),
                          'note': noteCtrl.text.trim(),
                        });
                        if (ctx.mounted) Navigator.pop(ctx);
                        await _loadSubscriptions();
                        _showSnack('Subscription activated successfully');
                      } catch (e) {
                        setDialogState(() => submitting = false);
                        _showSnack('Grant failed: $e', isError: true);
                      }
                    },
              child: Text(submitting ? 'Activating...' : 'Activate Plan'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildTopActionButton() {
    switch (_tabController.index) {
      case 0:
        return FilledButton.icon(
          onPressed: () => _showPlanDialog(),
          icon: const Icon(Icons.add, size: 18),
          label: const Text('New Plan'),
        );
      case 1:
        return FilledButton.icon(
          onPressed: _savingConfig ? null : _saveAllSettingsAndCosts,
          icon: _savingConfig
              ? const SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                )
              : const Icon(Icons.save_outlined, size: 18),
          label: Text(_savingConfig ? 'Saving...' : 'Save All Config'),
        );
      case 2:
        return FilledButton.icon(
          onPressed: () => _showCodeDialog(),
          icon: const Icon(Icons.add, size: 18),
          label: const Text('New Code'),
        );
      case 3:
        return FilledButton.icon(
          onPressed: () => _showManualGrantDialog(),
          icon: const Icon(Icons.card_membership, size: 18),
          label: const Text('Grant Plan'),
        );
      default:
        return const SizedBox.shrink();
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final activePlansCount = _plans.where((p) => p['active'] != false).length;
    final activeSubsCount =
        _totalActiveSubsCount ?? _subscriptions.where((s) => s['status'] == 'active').length;
    final activeCodesCount =
        _totalActiveCodesCount ?? _codes.where((c) => c['active'] != false).length;
    final totalCodesCount = _totalCodesCount ?? _codes.length;
    final signupBonus = _monetizationSettings['student_signup_bonus_credits'] ?? 50;

    return Scaffold(
      backgroundColor: theme.colorScheme.surface,
      body: Column(
        children: [
          // Executive Header Bar
          Container(
            padding: const EdgeInsets.fromLTRB(24, 20, 24, 16),
            decoration: BoxDecoration(
              color: theme.colorScheme.surface,
              border: Border(
                bottom: BorderSide(color: theme.dividerColor.withValues(alpha: 0.4)),
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Monetization & Credits Studio',
                        style: theme.textTheme.headlineSmall?.copyWith(
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                    IconButton(
                      tooltip: 'Refresh all',
                      onPressed: _loadAll,
                      icon: const Icon(Icons.refresh),
                    ),
                    const SizedBox(width: 8),
                    _buildTopActionButton(),
                  ],
                ),
                const SizedBox(height: 14),

                // 4-Card KPI Strip
                LayoutBuilder(
                  builder: (context, constraints) {
                    final cols = constraints.maxWidth > 900 ? 4 : 2;
                    return GridView.count(
                      crossAxisCount: cols,
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      crossAxisSpacing: 12,
                      mainAxisSpacing: 12,
                      childAspectRatio: constraints.maxWidth > 900 ? 3.2 : 2.6,
                      children: [
                        _kpiTile(
                          theme,
                          icon: Icons.layers_outlined,
                          color: Colors.indigo,
                          label: 'Published Plans',
                          value: '$activePlansCount / ${_plans.length}',
                          onTap: () => _tabController.animateTo(0),
                        ),
                        _kpiTile(
                          theme,
                          icon: Icons.card_giftcard_outlined,
                          color: Colors.teal,
                          label: 'Student Signup Bonus',
                          value: '$signupBonus Credits',
                          onTap: () => _tabController.animateTo(1),
                        ),
                        _kpiTile(
                          theme,
                          icon: Icons.confirmation_number_outlined,
                          color: Colors.amber.shade800,
                          label: 'Active Sponsor Codes',
                          value: '$activeCodesCount / $totalCodesCount',
                          onTap: () => _tabController.animateTo(2),
                        ),
                        _kpiTile(
                          theme,
                          icon: Icons.verified_user_outlined,
                          color: Colors.green.shade700,
                          label: 'Active Subscriptions',
                          value: '$activeSubsCount',
                          onTap: () => _tabController.animateTo(3),
                        ),
                      ],
                    );
                  },
                ),
                const SizedBox(height: 12),

                TabBar(
                  controller: _tabController,
                  isScrollable: true,
                  tabAlignment: TabAlignment.start,
                  tabs: const [
                    Tab(icon: Icon(Icons.layers_outlined, size: 18), text: 'Subscription Plans'),
                    Tab(icon: Icon(Icons.tune, size: 18), text: 'Signup Bonus & Costs'),
                    Tab(icon: Icon(Icons.confirmation_number_outlined, size: 18), text: 'Sponsor & Promo Codes'),
                    Tab(icon: Icon(Icons.verified_user_outlined, size: 18), text: 'Subscriptions & Grants'),
                    Tab(icon: Icon(Icons.account_balance_wallet_outlined, size: 18), text: 'User Wallet Lookup'),
                  ],
                ),
              ],
            ),
          ),

          // Main Tab Body
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : TabBarView(
                    controller: _tabController,
                    children: [
                      _buildPlansTab(theme),
                      _buildBonusAndConfigTab(theme),
                      _buildCodesTab(theme),
                      _buildSubscriptionsTab(theme),
                      _buildWalletLookupTab(theme),
                    ],
                  ),
          ),
        ],
      ),
    );
  }

  Widget _kpiTile(
    ThemeData theme, {
    required IconData icon,
    required Color color,
    required String label,
    required String value,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: theme.dividerColor.withValues(alpha: 0.5)),
          color: theme.colorScheme.surfaceContainerLow,
        ),
        child: Row(
          children: [
            Container(
              width: 38,
              height: 38,
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(icon, color: color, size: 20),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.labelSmall?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    value,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  // ==================== TAB 1: SUBSCRIPTION PLANS ====================
  Widget _buildPlansTab(ThemeData theme) {
    final q = _planSearch.trim().toLowerCase();
    final filtered = _plans.where((p) {
      if (_audienceFilter != 'all' && p['audience'] != _audienceFilter) return false;
      if (q.isNotEmpty) {
        final name = (p['name'] ?? '').toString().toLowerCase();
        return name.contains(q);
      }
      return true;
    }).toList();

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: _audienceLabels.entries.map((entry) {
                final count = entry.key == 'all'
                    ? _plans.length
                    : _plans.where((p) => p['audience'] == entry.key).length;
                return ChoiceChip(
                  label: Text('${entry.value} ($count)'),
                  selected: _audienceFilter == entry.key,
                  onSelected: (_) => setState(() => _audienceFilter = entry.key),
                );
              }).toList(),
            ),
            SizedBox(
              width: 240,
              child: TextField(
                decoration: const InputDecoration(
                  prefixIcon: Icon(Icons.search, size: 18),
                  hintText: 'Search plans...',
                  isDense: true,
                  border: OutlineInputBorder(),
                ),
                onChanged: (v) => setState(() => _planSearch = v),
              ),
            ),
          ],
        ),
        const SizedBox(height: 20),

        DailyImageQuotasCard(
          onSaved: () async {
            await Future.wait([_loadPlans(), _loadSettingsAndCosts()]);
          },
        ),
        const SizedBox(height: 20),

        if (filtered.isEmpty)
          Container(
            padding: const EdgeInsets.symmetric(vertical: 48, horizontal: 24),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: theme.dividerColor.withValues(alpha: 0.5)),
            ),
            child: Column(
              children: [
                Icon(Icons.layers_clear_outlined, size: 42, color: theme.colorScheme.outline),
                const SizedBox(height: 12),
                Text(
                  'No subscription plans found',
                  style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 16),
                Wrap(
                  spacing: 12,
                  runSpacing: 8,
                  alignment: WrapAlignment.center,
                  children: [
                    FilledButton.icon(
                      onPressed: () => _showPlanDialog(),
                      icon: const Icon(Icons.add),
                      label: const Text('Create Plan'),
                    ),
                    if (_plans.isEmpty)
                      OutlinedButton.icon(
                        onPressed: _seedRecommendedPlans,
                        icon: const Icon(Icons.auto_awesome),
                        label: const Text('Seed Recommended Starter Plans'),
                      ),
                  ],
                ),
              ],
            ),
          )
        else
          LayoutBuilder(
            builder: (context, constraints) {
              final cols = constraints.maxWidth > 1100
                  ? 3
                  : constraints.maxWidth > 680
                      ? 2
                      : 1;
              return Wrap(
                spacing: 16,
                runSpacing: 16,
                children: filtered.map((plan) {
                  final cardWidth = (constraints.maxWidth - (cols - 1) * 16) / cols;
                  return SizedBox(
                    width: cardWidth,
                    child: _buildPlanCard(theme, plan),
                  );
                }).toList(),
              );
            },
          ),
      ],
    );
  }

  Widget _buildPlanCard(ThemeData theme, Map<String, dynamic> plan) {
    final price = (plan['price_ngn'] ?? plan['price'] ?? 0) as num;
    final quotas = (plan['quotas'] as Map<String, dynamic>?) ?? {};
    final seatCfg = (plan['seat_config'] as Map<String, dynamic>?) ?? {};
    final addon = (plan['addon_grants'] as Map<String, dynamic>?) ?? {};
    final audience = (plan['audience'] ?? 'student').toString();
    final isActive = plan['active'] != false;
    final color = _audienceColor(audience);
    final bullets = (plan['display_features'] as List<dynamic>?)
            ?.map((e) => e.toString())
            .take(4)
            .toList() ??
        [];

    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(
          color: plan['is_popular'] == true
              ? color.withValues(alpha: 0.6)
              : theme.dividerColor.withValues(alpha: 0.5),
          width: plan['is_popular'] == true ? 1.5 : 1,
        ),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(
                    _audienceLabels[audience] ?? audience,
                    style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: color),
                  ),
                ),
                const SizedBox(width: 6),
                if (plan['is_popular'] == true)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(
                      color: Colors.green.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      'Popular',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: Colors.green.shade700,
                      ),
                    ),
                  ),
                const Spacer(),
                Switch(
                  value: isActive,
                  onChanged: (v) => _togglePlanActive(plan, v),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              plan['name']?.toString() ?? 'Untitled',
              style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 6),
            Row(
              crossAxisAlignment: CrossAxisAlignment.baseline,
              textBaseline: TextBaseline.alphabetic,
              children: [
                Text(
                  '₦${NumberFormat('#,##0').format(price)}',
                  style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800),
                ),
                const SizedBox(width: 6),
                Text(
                  '${plan['billing_cycle'] ?? 'monthly'} (${plan['validity_days'] ?? 30}d)',
                  style: theme.textTheme.bodySmall,
                ),
              ],
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: audience == 'addon'
                  ? [
                      _statPill('+${addon['credits'] ?? 0} cr'),
                      _statPill('+${addon['voice_turns'] ?? 0} voice'),
                      _statPill('+${addon['hd_images'] ?? 0} HD img'),
                      if (((addon['extra_seats'] as num?) ?? 0) > 0)
                        _statPill('+${addon['extra_seats']} seats'),
                    ]
                  : [
                      _statPill('${seatCfg['max_student_seats'] ?? 1} seat(s)'),
                      _statPill(plan['fair_use_unlimited_text'] == true
                          ? 'Fair-Use Text'
                          : '${quotas['monthly_ai_credits'] ?? 0} cr/mo'),
                      _statPill('${quotas['monthly_voice_turns'] ?? 0} voice/mo'),
                      _statPill('${quotas['monthly_hd_images'] ?? 0} HD img/mo'),
                      _statPill(
                        ((quotas['daily_hd_image_cap'] as num?)?.toInt() ?? 0) == 0
                            ? 'Unlimited img/day'
                            : '${quotas['daily_hd_image_cap']} img/day',
                      ),
                    ],
            ),
            if (bullets.isNotEmpty) ...[
              const SizedBox(height: 12),
              ...bullets.map(
                (b) => Padding(
                  padding: const EdgeInsets.only(bottom: 4),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Icon(Icons.check, size: 15, color: Colors.green),
                      const SizedBox(width: 6),
                      Expanded(child: Text(b, style: theme.textTheme.bodySmall)),
                    ],
                  ),
                ),
              ),
            ],
            const Divider(height: 22),
            Row(
              children: [
                IconButton(
                  tooltip: 'Delete plan',
                  icon: Icon(Icons.delete_outline, size: 18, color: Colors.red.shade600),
                  onPressed: () => _deletePlan(plan),
                ),
                const Spacer(),
                TextButton.icon(
                  onPressed: () => _showPlanDialog(plan, true),
                  icon: const Icon(Icons.copy_outlined, size: 16),
                  label: const Text('Clone'),
                ),
                const SizedBox(width: 6),
                FilledButton.tonalIcon(
                  onPressed: () => _showPlanDialog(plan),
                  icon: const Icon(Icons.edit_outlined, size: 16),
                  label: const Text('Edit'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _statPill(String text) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(text, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600)),
    );
  }

  // ==================== TAB 2: REGISTRATION BONUS & CONFIG ====================
  Widget _buildBonusAndConfigTab(ThemeData theme) {
    Widget numField(String key, String label, String suffix) {
      return TextField(
        controller: _monControllers[key],
        keyboardType: TextInputType.number,
        decoration: InputDecoration(
          labelText: label,
          suffixText: suffix,
          border: const OutlineInputBorder(),
          isDense: true,
        ),
      );
    }

    Widget costField(String key, String label) {
      final ctrl = _costControllers.putIfAbsent(
        key,
        () => TextEditingController(text: (_creditCosts[key] ?? 1).toString()),
      );
      return TextField(
        controller: ctrl,
        keyboardType: TextInputType.number,
        decoration: InputDecoration(
          labelText: label,
          suffixText: 'cr',
          border: const OutlineInputBorder(),
          isDense: true,
        ),
      );
    }

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        // Card 1: Registration Bonuses
        Card(
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
            side: BorderSide(color: theme.dividerColor.withValues(alpha: 0.5)),
          ),
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.card_giftcard_outlined, color: Colors.teal),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Registration Bonuses (Dynamic — Replaces Hardcoded Defaults)',
                        style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
                      ),
                    ),
                    Wrap(
                      spacing: 6,
                      children: [0, 25, 50, 100].map((preset) {
                        return ActionChip(
                          visualDensity: VisualDensity.compact,
                          label: Text('Student: $preset cr', style: const TextStyle(fontSize: 11)),
                          onPressed: () {
                            setState(() {
                              _monControllers['student_signup_bonus_credits']?.text =
                                  preset.toString();
                            });
                          },
                        );
                      }).toList(),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                Wrap(
                  spacing: 14,
                  runSpacing: 14,
                  children: [
                    SizedBox(
                      width: 240,
                      child: numField('student_signup_bonus_credits', 'Student Signup Credits', 'cr'),
                    ),
                    SizedBox(
                      width: 240,
                      child: numField('student_signup_bonus_voice_turns', 'Student Signup Voice Turns', 'turns'),
                    ),
                    SizedBox(
                      width: 240,
                      child: numField('student_signup_bonus_hd_images', 'Student Signup HD Images', 'img'),
                    ),
                    SizedBox(
                      width: 240,
                      child: numField('parent_signup_bonus_credits', 'Parent Signup Credits', 'cr'),
                    ),
                    SizedBox(
                      width: 240,
                      child: numField('managed_child_signup_bonus_credits', 'Managed Child Starter Credits', 'cr'),
                    ),
                    SizedBox(
                      width: 240,
                      child: numField('school_enrolled_student_bonus_credits', 'School Student Starter Credits', 'cr'),
                    ),
                    SizedBox(
                      width: 240,
                      child: numField('sponsor_signup_bonus_credits', 'Sponsor Signup Credits', 'cr'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),

        // Card 2: Free Tier & Pilot Guardrails + Paystack Public Key
        Card(
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
            side: BorderSide(color: theme.dividerColor.withValues(alpha: 0.5)),
          ),
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.shield_outlined, color: Colors.indigo),
                    const SizedBox(width: 8),
                    Text(
                      'Free Tier Limits, School Pilot & Payment Gateway',
                      style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                Wrap(
                  spacing: 14,
                  runSpacing: 14,
                  children: [
                    SizedBox(
                      width: 240,
                      child: numField('free_parent_max_children', 'Free Parent Max Children', 'kids'),
                    ),
                    SizedBox(
                      width: 240,
                      child: numField('free_daily_hd_image_cap', 'Free Tier Daily Image Limit (0 = Unl.)', 'img/day'),
                    ),
                    SizedBox(
                      width: 240,
                      child: numField('unlimited_daily_hd_image_cap', 'Legacy Pro Daily Image Limit (0 = Unl.)', 'img/day'),
                    ),
                    SizedBox(
                      width: 240,
                      child: numField('school_pilot_seat_limit', 'School Pilot Seat Limit', 'seats'),
                    ),
                    SizedBox(
                      width: 240,
                      child: numField('school_pilot_credit_pool', 'School Pilot Credit Pool', 'cr'),
                    ),
                    SizedBox(
                      width: 240,
                      child: numField('school_pilot_validity_days', 'School Pilot Duration', 'days'),
                    ),
                    SizedBox(
                      width: 240,
                      child: numField('low_credit_warning_threshold', 'Low-Credit Alert Threshold', 'cr'),
                    ),
                    SizedBox(
                      width: 340,
                      child: TextField(
                        controller: _paystackPublicKeyCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Paystack Public Key (pk_live_ / pk_test_)',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),

        // Card 3: Per-Action Credit Costs
        Card(
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
            side: BorderSide(color: theme.dividerColor.withValues(alpha: 0.5)),
          ),
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.bolt, color: Colors.amber),
                    const SizedBox(width: 8),
                    Text(
                      'AI Action Credit Costs (Spillover & Pay-As-You-Go)',
                      style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                Wrap(
                  spacing: 14,
                  runSpacing: 14,
                  children: [
                    SizedBox(width: 220, child: costField('tutor_chat', 'AI Tutor Chat Turn')),
                    SizedBox(width: 220, child: costField('voice_tutor_session', 'Voice Session Entry')),
                    SizedBox(width: 220, child: costField('voice_tutor_turn', 'Voice Turn Spillover')),
                    SizedBox(width: 220, child: costField('tutor_visual_illustration', 'New HD Illustration')),
                    SizedBox(width: 220, child: costField('note_summarize', 'Note Summary AI')),
                    SizedBox(width: 220, child: costField('exam_hint', 'Exam Hint')),
                    SizedBox(width: 220, child: costField('exam_teach', 'Exam Teach Topic')),
                    SizedBox(width: 220, child: costField('exam_evaluate', 'Exam Evaluation')),
                    SizedBox(width: 220, child: costField('exam_analyze_results', 'Exam Result Diagnosis')),
                    SizedBox(width: 220, child: costField('theory_evaluate', 'Theory Paper Grading')),
                    SizedBox(width: 220, child: costField('career_assessment', 'Career Assessment')),
                    SizedBox(width: 220, child: costField('resume_generate', 'Resume Generate')),
                    SizedBox(width: 220, child: costField('resume_tailor', 'Resume Tailor')),
                    SizedBox(width: 220, child: costField('resume_optimize', 'Resume Optimize')),
                    SizedBox(width: 220, child: costField('resume_finetune', 'Resume AI Fine-Tune')),
                    SizedBox(width: 220, child: costField('resume_extract_url', 'Resume Extract URL')),
                    SizedBox(width: 220, child: costField('study_insight', 'Study Plan Insight')),
                  ],
                ),
                const SizedBox(height: 20),
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    OutlinedButton.icon(
                      onPressed: _savingConfig ? null : _resetConfigToDefaults,
                      icon: const Icon(Icons.restore),
                      label: const Text('Reset Defaults'),
                    ),
                    const SizedBox(width: 12),
                    FilledButton.icon(
                      onPressed: _savingConfig ? null : _saveAllSettingsAndCosts,
                      icon: const Icon(Icons.save_outlined),
                      label: Text(_savingConfig ? 'Saving...' : 'Save All Credit & Bonus Settings'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  // ==================== TAB 3: SPONSOR & PROMO CODES ====================
  Widget _buildCodesTab(ThemeData theme) {
    final q = _codeSearch.trim().toLowerCase();
    final filtered = _codes.where((c) {
      if (_codeTypeFilter != 'all' &&
          (c['code_type'] ?? 'credit_voucher') != _codeTypeFilter) {
        return false;
      }
      if (q.isEmpty) return true;
      final id = (c['id'] ?? '').toString().toLowerCase();
      final sponsor = (c['sponsor_name'] ?? '').toString().toLowerCase();
      return id.contains(q) || sponsor.contains(q);
    }).toList();

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            SizedBox(
              width: 240,
              child: TextField(
                decoration: const InputDecoration(
                  hintText: 'Search code or sponsor...',
                  prefixIcon: Icon(Icons.search, size: 18),
                  isDense: true,
                  border: OutlineInputBorder(),
                ),
                onChanged: (v) => setState(() => _codeSearch = v),
              ),
            ),
            ChoiceChip(
              label: Text('All (${_codes.length})'),
              selected: _codeTypeFilter == 'all',
              onSelected: (_) => setState(() => _codeTypeFilter = 'all'),
            ),
            ChoiceChip(
              label: const Text('Sponsored Seats'),
              selected: _codeTypeFilter == 'sponsored_seat',
              onSelected: (_) => setState(() => _codeTypeFilter = 'sponsored_seat'),
            ),
            ChoiceChip(
              label: const Text('Credit Vouchers'),
              selected: _codeTypeFilter == 'credit_voucher',
              onSelected: (_) => setState(() => _codeTypeFilter = 'credit_voucher'),
            ),
            ChoiceChip(
              label: const Text('Promo Discounts'),
              selected: _codeTypeFilter == 'promo_discount',
              onSelected: (_) => setState(() => _codeTypeFilter = 'promo_discount'),
            ),
          ],
        ),
        const SizedBox(height: 16),
        if (filtered.isEmpty)
          const Padding(
            padding: EdgeInsets.all(32),
            child: Center(child: Text('No codes in this category yet.')),
          )
        else
          ...filtered.map((code) {
            final used = (code['used_count'] as num?)?.toInt() ?? 0;
            final maxUses = (code['max_uses'] as num?)?.toInt() ?? 0;
            final progress = maxUses > 0 ? (used / maxUses).clamp(0.0, 1.0) : 0.0;
            final type = (code['code_type'] ?? 'credit_voucher').toString();
            final active = code['active'] != false;
            final codeId = code['id']?.toString() ?? '';

            return Card(
              elevation: 0,
              margin: const EdgeInsets.only(bottom: 10),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
                side: BorderSide(color: theme.dividerColor.withValues(alpha: 0.5)),
              ),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Wrap(
                            spacing: 8,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            children: [
                              SelectableText(
                                codeId,
                                style: const TextStyle(
                                  fontFamily: 'monospace',
                                  fontWeight: FontWeight.bold,
                                  fontSize: 15,
                                ),
                              ),
                              IconButton(
                                tooltip: 'Copy code',
                                visualDensity: VisualDensity.compact,
                                icon: const Icon(Icons.copy, size: 15),
                                onPressed: () {
                                  Clipboard.setData(ClipboardData(text: codeId));
                                  _showSnack('Copied $codeId');
                                },
                              ),
                              _statPill(type),
                              if (code['sponsorId'] != null)
                                _statPill('Sponsor Linked'),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(
                            '${code['sponsor_name'] ?? 'Akeko+'} • $used / $maxUses used'
                            '${type == 'promo_discount' ? ' • ${code['discount_percent'] ?? 0}% discount' : ' • ${code['credits'] ?? 0} cr · ${code['voice_turns'] ?? 0} voice · ${code['hd_images'] ?? 0} HD img'}',
                            style: theme.textTheme.bodySmall,
                          ),
                          const SizedBox(height: 6),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(4),
                            child: LinearProgressIndicator(value: progress, minHeight: 5),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 12),
                    Switch(
                      value: active,
                      onChanged: (v) => _toggleCodeActive(code, v),
                    ),
                    IconButton(
                      tooltip: 'View redemptions',
                      icon: const Icon(Icons.people_outline),
                      onPressed: () => _showCodeRedemptionsDialog(codeId),
                    ),
                    IconButton(
                      tooltip: 'Edit code',
                      icon: const Icon(Icons.edit_outlined),
                      onPressed: () => _showCodeDialog(code),
                    ),
                    IconButton(
                      tooltip: 'Delete code',
                      icon: Icon(Icons.delete_outline, color: Colors.red.shade600),
                      onPressed: () => _deleteCode(code),
                    ),
                  ],
                ),
              ),
            );
          }),
      ],
    );
  }

  // ==================== TAB 4: ACTIVE SUBSCRIPTIONS & GRANTS ====================
  Widget _buildSubscriptionsTab(ThemeData theme) {
    final filtered = _subStatusFilter == 'all'
        ? _subscriptions
        : _subscriptions.where((s) => s['status'] == _subStatusFilter).toList();

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Wrap(
          spacing: 8,
          children: [
            ChoiceChip(
              label: Text('All (${_subscriptions.length})'),
              selected: _subStatusFilter == 'all',
              onSelected: (_) => setState(() => _subStatusFilter = 'all'),
            ),
            ChoiceChip(
              label: const Text('Active'),
              selected: _subStatusFilter == 'active',
              onSelected: (_) => setState(() => _subStatusFilter = 'active'),
            ),
            ChoiceChip(
              label: const Text('Expired'),
              selected: _subStatusFilter == 'expired',
              onSelected: (_) => setState(() => _subStatusFilter = 'expired'),
            ),
            ChoiceChip(
              label: const Text('Cancelled'),
              selected: _subStatusFilter == 'cancelled',
              onSelected: (_) => setState(() => _subStatusFilter = 'cancelled'),
            ),
          ],
        ),
        const SizedBox(height: 16),
        if (filtered.isEmpty)
          const Padding(
            padding: EdgeInsets.all(32),
            child: Center(
              child: Text('No subscriptions recorded yet. Use "Grant Plan" or Paystack checkout.'),
            ),
          )
        else
          ...filtered.map((sub) {
            final subId = sub['id']?.toString() ?? '';
            final status = (sub['status'] ?? 'active').toString();
            final exp = (sub['expiresAt'] as Timestamp?)?.toDate();
            final amount = ((sub['amountPaidKobo'] as num?)?.toInt() ?? 0) ~/ 100;
            return Card(
              elevation: 0,
              margin: const EdgeInsets.only(bottom: 10),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
                side: BorderSide(color: theme.dividerColor.withValues(alpha: 0.5)),
              ),
              child: ListTile(
                leading: CircleAvatar(
                  backgroundColor:
                      (status == 'active' ? Colors.green : Colors.orange).withValues(alpha: 0.14),
                  child: Icon(
                    status == 'active' ? Icons.check_circle_outline : Icons.history,
                    color: status == 'active' ? Colors.green.shade700 : Colors.orange.shade800,
                  ),
                ),
                title: Text(
                  '${sub['planName'] ?? sub['planId']} (${sub['audience'] ?? 'student'})',
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
                subtitle: Text(
                  'Owner: ${sub['ownerUid']} • Seats: ${sub['seatLimit'] ?? 1} • Source: ${sub['paymentSource'] ?? 'paystack'}'
                  '${exp != null ? ' • Expires ${DateFormat('MMM d, y').format(exp)}' : ''}',
                ),
                trailing: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text(
                          status.toUpperCase(),
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.bold,
                            color: status == 'active'
                                ? Colors.green.shade700
                                : status == 'cancelled'
                                    ? Colors.red.shade700
                                    : Colors.orange.shade800,
                          ),
                        ),
                        Text('₦${NumberFormat('#,##0').format(amount)}'),
                      ],
                    ),
                    const SizedBox(width: 8),
                    PopupMenuButton<String>(
                      tooltip: 'Manage subscription',
                      onSelected: (action) {
                        if (action == 'extend_30') {
                          _mutateSubscription(subscriptionId: subId, mode: 'extend', extendDays: 30);
                        } else if (action == 'extend_90') {
                          _mutateSubscription(subscriptionId: subId, mode: 'extend', extendDays: 90);
                        } else if (action == 'cancel') {
                          _mutateSubscription(subscriptionId: subId, mode: 'cancel');
                        }
                      },
                      itemBuilder: (_) => const [
                        PopupMenuItem(value: 'extend_30', child: Text('Extend +30 days')),
                        PopupMenuItem(value: 'extend_90', child: Text('Extend +90 days')),
                        PopupMenuItem(
                          value: 'cancel',
                          child: Text('Cancel subscription', style: TextStyle(color: Colors.red)),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            );
          }),
      ],
    );
  }

  // ==================== TAB 5: USER WALLET & COVERAGE LOOKUP ====================
  Widget _buildWalletLookupTab(ThemeData theme) {
    final u = _lookedUpUser;
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Card(
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
            side: BorderSide(color: theme.dividerColor.withValues(alpha: 0.5)),
          ),
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Inspect User Wallet, Sponsor / Parent Coverage & Manual Adjustment',
                  style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _lookupEmailCtrl,
                        decoration: const InputDecoration(
                          labelText: 'User Email Address',
                          prefixIcon: Icon(Icons.search),
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                        onSubmitted: (_) => _lookupUserByEmail(),
                      ),
                    ),
                    const SizedBox(width: 12),
                    FilledButton.icon(
                      onPressed: _lookingUpUser ? null : _lookupUserByEmail,
                      icon: _lookingUpUser
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                            )
                          : const Icon(Icons.search),
                      label: const Text('Lookup'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        if (u != null) ...[
          const SizedBox(height: 16),
          Card(
            elevation: 0,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
              side: BorderSide(color: theme.dividerColor.withValues(alpha: 0.5)),
            ),
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '${u['fullName'] ?? u['displayName'] ?? 'User'} (${u['role'] ?? 'student'})',
                              style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
                            ),
                            Text(u['email']?.toString() ?? '', style: theme.textTheme.bodySmall),
                          ],
                        ),
                      ),
                      FilledButton.tonalIcon(
                        onPressed: () => _showManualGrantDialog(u['email']?.toString() ?? ''),
                        icon: const Icon(Icons.card_membership, size: 18),
                        label: const Text('Grant Plan'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Wrap(
                    spacing: 10,
                    runSpacing: 8,
                    children: [
                      _statPill('Personal Credits: ${u['ai_credits'] ?? 0}'),
                      _statPill('Org/Sponsor Credits: ${u['org_credits'] ?? 0}'),
                      _statPill('Voice Boost: ${u['voice_turns_addon'] ?? 0}'),
                      _statPill('HD Img Boost: ${u['hd_images_addon'] ?? 0}'),
                      if (u['is_unlimited'] == true || u['ai_unlimited'] == true)
                        _statPill('Unlimited Flag Active'),
                      if (u['institution'] != null && u['institution'].toString().isNotEmpty)
                        _statPill('School: ${u['institution']}'),
                      if (_lookedUpParentLinks.isNotEmpty)
                        _statPill(
                          'Linked Parents: ${_lookedUpParentLinks.map((p) => p['parentName']).join(', ')}',
                        ),
                    ],
                  ),
                  const Divider(height: 28),
                  Text(
                    'Adjust Wallet Balances (Use negative values to deduct)',
                    style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 12,
                    runSpacing: 12,
                    children: [
                      SizedBox(
                        width: 160,
                        child: TextField(
                          controller: _adjustCreditsCtrl,
                          keyboardType: const TextInputType.numberWithOptions(signed: true),
                          decoration: const InputDecoration(
                            labelText: '+/- AI Credits',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                      ),
                      SizedBox(
                        width: 160,
                        child: TextField(
                          controller: _adjustVoiceCtrl,
                          keyboardType: const TextInputType.numberWithOptions(signed: true),
                          decoration: const InputDecoration(
                            labelText: '+/- Voice Turns',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                      ),
                      SizedBox(
                        width: 160,
                        child: TextField(
                          controller: _adjustImagesCtrl,
                          keyboardType: const TextInputType.numberWithOptions(signed: true),
                          decoration: const InputDecoration(
                            labelText: '+/- HD Images',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                      ),
                      SizedBox(
                        width: 280,
                        child: TextField(
                          controller: _adjustReasonCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Audit Reason',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Align(
                    alignment: Alignment.centerRight,
                    child: FilledButton.icon(
                      onPressed: _adjustingWallet ? null : _submitWalletAdjustment,
                      icon: _adjustingWallet
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                            )
                          : const Icon(Icons.check),
                      label: Text(_adjustingWallet ? 'Applying...' : 'Apply Wallet Adjustment'),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ],
    );
  }
}
