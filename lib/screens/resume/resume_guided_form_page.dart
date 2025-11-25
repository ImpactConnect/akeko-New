import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

class ResumeGuidedFormPage extends StatefulWidget {
  final String? resumeId;
  const ResumeGuidedFormPage({super.key, this.resumeId});

  @override
  State<ResumeGuidedFormPage> createState() => _ResumeGuidedFormPageState();
}

class _ResumeGuidedFormPageState extends State<ResumeGuidedFormPage> {
  final _db = FirebaseFirestore.instance;
  int _step = 0;
  bool _importFromProfile = true;
  String? _uid;

  // Step 1: Contact & Bio
  final _firstName = TextEditingController();
  final _lastName = TextEditingController();
  final _email = TextEditingController();
  final _phone = TextEditingController();
  final _location = TextEditingController();
  final _linkedin = TextEditingController();
  final _github = TextEditingController();
  final _portfolio = TextEditingController();
  final _summary = TextEditingController();

  // Step 2: Education
  List<Map<String, String>> _education = [];

  // Step 3: Experience
  List<Map<String, String>> _experience = [];

  // Step 4: Skills & Tools
  final _technicalSkills = <String>[];
  final _softSkills = <String>[];
  final _languages = <String>[];

  // Step 5: Certifications & Awards
  List<Map<String, String>> _certs = [];

  // Step 6: Target Role & Preferences
  final _targetTitles = <String>[];
  final _industryKeywords = <String>[];
  final _jobRequirements = <String>[];
  final _roleRequirementsCtrl = TextEditingController();
  String _seniority = 'entry';
  String _template = 'ATS';

  @override
  void initState() {
    super.initState();
    _uid = FirebaseAuth.instance.currentUser?.uid;
    _maybeImportProfile();
  }

  Future<void> _maybeImportProfile() async {
    if (!_importFromProfile || _uid == null) return;
    try {
      final snap = await _db.collection('users').doc(_uid).get();
      final data = snap.data();
      if (data != null) {
        _firstName.text = (data['firstName'] ?? '').toString();
        _lastName.text = (data['lastName'] ?? '').toString();
        _email.text = (data['email'] ?? '').toString();
        _phone.text = (data['phone'] ?? '').toString();
        _location.text = (data['location'] ?? '').toString();
        _linkedin.text = (data['linkedin'] ?? '').toString();
        _github.text = (data['github'] ?? '').toString();
        _portfolio.text = (data['portfolio'] ?? '').toString();
      }
    } catch (_) {}
  }

  Future<void> _saveAll() async {
    final docRef = widget.resumeId != null
        ? _db.collection('resumes').doc(widget.resumeId)
        : _db.collection('resumes').doc();
    final uid = _uid;
    await docRef.set({
      'userId': uid,
      'title': '${_firstName.text} ${_lastName.text} Resume',
      'contact': {
        'firstName': _firstName.text.trim(),
        'lastName': _lastName.text.trim(),
        'email': _email.text.trim(),
        'phone': _phone.text.trim(),
        'location': _location.text.trim(),
        'linkedin': _linkedin.text.trim(),
        'github': _github.text.trim(),
        'portfolio': _portfolio.text.trim(),
      },
      'summary': _summary.text.trim(),
      'education': _education,
      'experience': _experience,
      'skills': {
        'technical': _technicalSkills,
        'soft': _softSkills,
        'languages': _languages,
      },
      'certifications': _certs,
      'target': {
        'titles': _targetTitles,
        'industryKeywords': _industryKeywords,
        'requirements': _roleRequirementsCtrl.text
            .split(RegExp(r'[\n;,]+'))
            .map((e) => e.trim())
            .where((e) => e.isNotEmpty)
            .toList(),
        'seniority': _seniority,
      },
      'template': _template.toLowerCase(),
      'updatedAt': FieldValue.serverTimestamp(),
      'createdAt': FieldValue.serverTimestamp(),
      'status': 'draft',
      'version': 1,
    }, SetOptions(merge: true));
  }

  @override
  void dispose() {
    _firstName.dispose();
    _lastName.dispose();
    _email.dispose();
    _phone.dispose();
    _location.dispose();
    _linkedin.dispose();
    _github.dispose();
    _portfolio.dispose();
    _summary.dispose();
    _roleRequirementsCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Guided Form')),
      body: Stepper(
        currentStep: _step,
        onStepContinue: () {
          if (_step < 5) setState(() => _step += 1); // keep within bounds
        },
        onStepCancel: () {
          if (_step > 0) setState(() => _step -= 1);
        },
        onStepTapped: (i){ setState(()=> _step = i); },
        steps: [
          Step(
            title: const Text('Contact & Bio'),
            content: Card(
              elevation: 2,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  children: [
                    Row(
                      children: [
                        Switch(
                          value: _importFromProfile,
                          onChanged: (v) {
                            setState(() => _importFromProfile = v);
                            _maybeImportProfile();
                          },
                        ),
                        const SizedBox(width: 8),
                        const Text('Import from profile'),
                      ],
                    ),
                    const SizedBox(height: 8),
                    TextField(controller: _firstName, decoration: const InputDecoration(labelText: 'First Name')),
                    const SizedBox(height: 8),
                    TextField(controller: _lastName, decoration: const InputDecoration(labelText: 'Last Name')),
                    const SizedBox(height: 8),
                    TextField(controller: _email, decoration: const InputDecoration(labelText: 'Email')),
                    const SizedBox(height: 8),
                    TextField(controller: _phone, decoration: const InputDecoration(labelText: 'Phone')),
                    const SizedBox(height: 8),
                    TextField(controller: _location, decoration: const InputDecoration(labelText: 'Location')),
                    const SizedBox(height: 8),
                    TextField(controller: _linkedin, decoration: const InputDecoration(labelText: 'LinkedIn URL (optional)')),
                    const SizedBox(height: 8),
                    TextField(controller: _github, decoration: const InputDecoration(labelText: 'GitHub URL (optional)')),
                    const SizedBox(height: 8),
                    TextField(controller: _portfolio, decoration: const InputDecoration(labelText: 'Portfolio URL (optional)')),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _summary,
                      minLines: 5,
                      maxLines: 8,
                      decoration: const InputDecoration(
                        labelText: 'Short bio / professional summary',
                        hintText: 'Example: Results-driven developer with 3+ years in Flutter...'
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          Step(
            title: const Text('Education'),
            content: Card(
              elevation: 2,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  children: [
                    ..._education.asMap().entries.map((e) => _EduTile(index: e.key, data: e.value, onChanged: (d){
                      setState(() => _education[e.key] = d);
                    })),
                    const SizedBox(height: 8),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: OutlinedButton.icon(
                        onPressed: () => setState(() => _education.add({'school':'','degree':'','field':'','start':'','end':'','honors':'','description':''})),
                        icon: const Icon(Icons.add),
                        label: const Text('Add education'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          Step(
            title: const Text('Experience'),
            content: Card(
              elevation: 2,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  children: [
                    ..._experience.asMap().entries.map((e)=> _ExpTile(index: e.key, data: e.value, onChanged: (d){
                      setState(()=> _experience[e.key] = d);
                    }, onRewrite: (text) async {
                      // Rewrite via backend later; for now simple dialog placeholder
                      final ctrl = TextEditingController(text: text);
                      await showDialog(context: context, builder: (_) => AlertDialog(
                        title: const Text('Rewrite my responsibility'),
                        content: TextField(minLines:3,maxLines:8,controller: ctrl),
                        actions: [
                          TextButton(onPressed: ()=> Navigator.pop(context), child: const Text('Cancel')),
                          ElevatedButton(onPressed: (){
                            setState(()=> _experience[e.key]['responsibilities'] = ctrl.text);
                            Navigator.pop(context);
                          }, child: const Text('Apply')),
                        ],
                      ));
                    })),
                    const SizedBox(height: 8),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: OutlinedButton.icon(
                        onPressed: () => setState(() => _experience.add({'title':'','company':'','start':'','end':'','responsibilities':'','achievements':'','metrics':''})),
                        icon: const Icon(Icons.add),
                        label: const Text('Add job'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          Step(
            title: const Text('Skills & Tools'),
            content: Card(
              elevation: 2,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _TagEditor(label: 'Technical skills', tags: _technicalSkills, onChanged: (tags){
                      setState(() {
                        _technicalSkills
                          ..clear()
                          ..addAll(tags);
                      });
                    }),
                    const SizedBox(height: 8),
                    _TagEditor(label: 'Soft skills', tags: _softSkills, onChanged: (tags){
                      setState(() {
                        _softSkills
                          ..clear()
                          ..addAll(tags);
                      });
                    }),
                    const SizedBox(height: 8),
                    _TagEditor(label: 'Languages', tags: _languages, onChanged: (tags){
                      setState(() {
                        _languages
                          ..clear()
                          ..addAll(tags);
                      });
                    }),
                  ],
                ),
              ),
            ),
          ),
          Step(
            title: const Text('Certifications & Awards'),
            content: Card(
              elevation: 2,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  children: [
                    ..._certs.asMap().entries.map((e)=> _CertTile(index:e.key, data:e.value, onChanged:(d){ setState(()=> _certs[e.key] = d);})),
                    const SizedBox(height:8),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: OutlinedButton.icon(
                        onPressed: ()=> setState(()=> _certs.add({'name':'','link':'','issuer':'','date':''})),
                        icon: const Icon(Icons.add),
                        label: const Text('Add certificate'),
                      ),
                    )
                  ],
                ),
              ),
            ),
          ),
          Step(
            title: const Text('Target Role & Preferences'),
            content: Card(
              elevation: 2,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _TagEditor(label: 'Target job title(s)', tags: _targetTitles, onChanged: (t){
                      setState(() {
                        _targetTitles
                          ..clear()
                          ..addAll(t);
                      });
                    } ),
                    const SizedBox(height: 8),
                    _TagEditor(label: 'Industry or role keywords', tags: _industryKeywords, onChanged: (t){
                      setState(() {
                        _industryKeywords
                          ..clear()
                          ..addAll(t);
                      });
                    } ),
                    const SizedBox(height: 12),
                    Text('Role Requirements', style: const TextStyle(fontWeight: FontWeight.bold)),
                    const SizedBox(height: 6),
                    TextField(controller: _roleRequirementsCtrl, minLines:3, maxLines:6, decoration: const InputDecoration(border: OutlineInputBorder(), hintText: 'Describe requirements for the target role')), 
                    const SizedBox(height: 12),
                    Text('Role Level', style: const TextStyle(fontWeight: FontWeight.bold)),
                    const SizedBox(height: 6),
                    DropdownButton<String>(
                      value: _seniority,
                      items: const [
                        DropdownMenuItem(value:'internship', child: Text('Internship')),
                        DropdownMenuItem(value:'entry', child: Text('Entry')),
                        DropdownMenuItem(value:'junior', child: Text('Junior')),
                        DropdownMenuItem(value:'mid', child: Text('Mid')),
                        DropdownMenuItem(value:'senior', child: Text('Senior')),
                      ],
                      onChanged: (v){ if(v!=null) setState(()=> _seniority = v);},
                    ),
                    const SizedBox(height: 12),
                    Text('Select Resume Template', style: const TextStyle(fontWeight: FontWeight.bold)),
                    const SizedBox(height: 6),
                    DropdownButton<String>(
                      value: _template,
                      items: const [
                        DropdownMenuItem(value:'ATS', child: Text('ATS')),
                        DropdownMenuItem(value:'Modern', child: Text('Modern')),
                        DropdownMenuItem(value:'One-page', child: Text('One-page')),
                        DropdownMenuItem(value:'Skill-based', child: Text('Skill-based')),
                      ],
                      onChanged: (v){ if(v!=null) setState(()=> _template = v);},
                    ),
                    const SizedBox(height: 12),
                    ElevatedButton.icon(
                      onPressed: () async { await _saveAll(); },
                      icon: const Icon(Icons.save_outlined),
                      label: const Text('Save all'),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _TagEditor extends StatefulWidget {
  final String label;
  final List<String> tags;
  final ValueChanged<List<String>> onChanged;
  const _TagEditor({required this.label, required this.tags, required this.onChanged});
  @override
  State<_TagEditor> createState() => _TagEditorState();
}

class _TagEditorState extends State<_TagEditor> {
  final _ctrl = TextEditingController();
  @override
  void dispose(){ _ctrl.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context){
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(widget.label, style: const TextStyle(fontWeight: FontWeight.bold)),
        Wrap(spacing:8, children: widget.tags.map((t)=> Chip(label: Text(t), onDeleted:(){
          final copy = [...widget.tags];
          copy.remove(t);
          widget.onChanged(copy);
        })).toList()),
        Row(children: [
          Expanded(child: TextField(controller: _ctrl, decoration: const InputDecoration(hintText: 'Add a tag'))),
          const SizedBox(width:8),
          ElevatedButton(onPressed:(){
            final v = _ctrl.text.trim();
            if(v.isEmpty) return;
            final copy = [...widget.tags, v];
            widget.onChanged(copy);
            _ctrl.clear();
          }, child: const Text('Add')),
        ])
      ],
    );
  }
}

class _EduTile extends StatelessWidget {
  final int index;
  final Map<String, String> data;
  final ValueChanged<Map<String, String>> onChanged;
  const _EduTile({required this.index, required this.data, required this.onChanged});
  @override
  Widget build(BuildContext context){
    Map<String, String> d = {...data};
    return Column(children:[
      TextField(decoration: const InputDecoration(labelText:'School'), onChanged:(v){ d['school']=v; onChanged(d);} ),
      const SizedBox(height: 8),
      TextField(decoration: const InputDecoration(labelText:'Degree'), onChanged:(v){ d['degree']=v; onChanged(d);} ),
      const SizedBox(height: 8),
      TextField(decoration: const InputDecoration(labelText:'Field'), onChanged:(v){ d['field']=v; onChanged(d);} ),
      const SizedBox(height: 8),
      TextField(decoration: const InputDecoration(labelText:'Start'), onChanged:(v){ d['start']=v; onChanged(d);} ),
      const SizedBox(height: 8),
      TextField(decoration: const InputDecoration(labelText:'End'), onChanged:(v){ d['end']=v; onChanged(d);} ),
      const SizedBox(height: 8),
      TextField(decoration: const InputDecoration(labelText:'Honors'), onChanged:(v){ d['honors']=v; onChanged(d);} ),
      const SizedBox(height: 8),
      TextField(minLines:3,maxLines:6, decoration: const InputDecoration(labelText:'Description'), onChanged:(v){ d['description']=v; onChanged(d);} ),
      const Divider(),
    ]);
  }
}

class _ExpTile extends StatelessWidget {
  final int index;
  final Map<String, String> data;
  final ValueChanged<Map<String, String>> onChanged;
  final Future<void> Function(String currentText) onRewrite;
  const _ExpTile({required this.index, required this.data, required this.onChanged, required this.onRewrite});
  @override
  Widget build(BuildContext context){
    Map<String, String> d = {...data};
    return Column(children:[
      TextField(decoration: const InputDecoration(labelText:'Job Title'), onChanged:(v){ d['title']=v; onChanged(d);} ),
      const SizedBox(height: 8),
      TextField(decoration: const InputDecoration(labelText:'Company'), onChanged:(v){ d['company']=v; onChanged(d);} ),
      const SizedBox(height: 8),
      TextField(decoration: const InputDecoration(labelText:'Start'), onChanged:(v){ d['start']=v; onChanged(d);} ),
      const SizedBox(height: 8),
      TextField(decoration: const InputDecoration(labelText:'End'), onChanged:(v){ d['end']=v; onChanged(d);} ),
      const SizedBox(height: 8),
      TextField(minLines:3,maxLines:6, decoration: const InputDecoration(labelText:'Responsibilities'), onChanged:(v){ d['responsibilities']=v; onChanged(d);} ),
      Row(children:[
        TextButton(onPressed: ()=> onRewrite(d['responsibilities'] ?? ''), child: const Text('Rewrite my responsibility')),
      ]),
      const SizedBox(height: 8),
      TextField(minLines:2,maxLines:5, decoration: const InputDecoration(labelText:'Achievements'), onChanged:(v){ d['achievements']=v; onChanged(d);} ),
      const SizedBox(height: 8),
      TextField(decoration: const InputDecoration(labelText:'Metrics'), onChanged:(v){ d['metrics']=v; onChanged(d);} ),
      const Divider(),
    ]);
  }
}

class _CertTile extends StatelessWidget {
  final int index;
  final Map<String, String> data;
  final ValueChanged<Map<String, String>> onChanged;
  const _CertTile({required this.index, required this.data, required this.onChanged});
  @override
  Widget build(BuildContext context){
    Map<String, String> d = {...data};
    return Column(children:[
      TextField(decoration: const InputDecoration(labelText:'Certificate'), onChanged:(v){ d['name']=v; onChanged(d);} ),
      const SizedBox(height: 8),
      TextField(decoration: const InputDecoration(labelText:'Link'), onChanged:(v){ d['link']=v; onChanged(d);} ),
      const SizedBox(height: 8),
      TextField(decoration: const InputDecoration(labelText:'Issuing Body'), onChanged:(v){ d['issuer']=v; onChanged(d);} ),
      const SizedBox(height: 8),
      TextField(decoration: const InputDecoration(labelText:'Date'), onChanged:(v){ d['date']=v; onChanged(d);} ),
      const Divider(),
    ]);
  }
}