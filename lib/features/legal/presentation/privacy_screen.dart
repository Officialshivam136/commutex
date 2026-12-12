import 'package:material_ui/material_ui.dart';

import '../../../core/design_system/design_system.dart';

/// Plain-language summary of what the app does with data today. A draft for the pilot: it must be
/// replaced by the privacy notice approved by the company's legal review before any real rollout.
class PrivacyScreen extends StatelessWidget {
  const PrivacyScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final c = context.colors;

    Widget section(String title, String body) => Padding(
          padding: const EdgeInsets.only(bottom: Space.xl),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Semantics(
                  header: true, child: Text(title, style: text.titleMedium)),
              const SizedBox(height: Space.sm),
              Text(body, style: text.bodyMedium),
            ],
          ),
        );

    return FormPage(
      title: 'Privacy notice',
      showBack: true,
      children: [
        const InlineBanner(
          'Draft. This summary is awaiting legal review and will be replaced by the final notice.',
          tone: BannerTone.warning,
        ),
        const SizedBox(height: Space.xl),
        section(
          'The short version',
          'CommuteX is for employees of companies that have joined. We never ask for your home address '
              '(you pick a neighbourhood), we do not sell your data or show adverts, and no money passes '
              'through CommuteX. You can delete your account at any time.',
        ),
        section(
          'What we collect',
          'Your work email, a password (stored only as a one-way hash), your name, role and how you plan to use '
              'CommuteX. For rides: your office, a pickup area and usual times, your vehicle if you drive, and the rides '
              'and seats you arrange. Only if you choose: a phone number, an emergency contact, a photo, ratings and '
              'reports, and live location during a ride. If you allow notifications, a push token that identifies your '
              'phone to Google Firebase so notices can reach you.',
        ),
        section(
          'Live location',
          'Off unless you switch it on for one ride. Only the people on that ride see it, from 30 minutes before '
              'departure to 3 hours after, and only while the ride screen is open. It is deleted when you stop, leave the '
              'screen or the window ends. Company admins cannot see it. We never track you in the background.',
        ),
        section(
          'Who can see what',
          'Coworkers see your name, role, photo (if you show it) and, for rides, areas, times and vehicle, with only the '
              'last four characters of the plate. Your company admins can see names, work emails, account status, vehicles '
              'and the safety reports sent to them. They cannot see your phone number, emergency contact, home area, trips '
              'or location.',
        ),
        section(
          'Who we share data with',
          'Only the service providers that run CommuteX (database and hosting, email delivery, Google Firebase for push '
              'notifications) and where the law requires it.',
        ),
        section(
          'Deleting your data',
          'Account > Delete my account. You are signed out, your rides and seats are cancelled, and live location is '
              'deleted at once. You have 7 days to change your mind; after that your profile, photo, phone, emergency '
              'contact, vehicles, commute and notifications are permanently deleted. Safety reports may be kept for a '
              'limited time for safety and legal reasons.',
        ),
        section(
          'Your rights',
          'You can see, correct or erase your data, withdraw consent and make a complaint. Most of this is in Account. '
              'The full privacy notice, with the privacy contact, is on the CommuteX website.',
        ),
        Text('Questions? Contact your company admin.',
            style: text.bodySmall!.copyWith(color: c.textMuted)),
      ],
    );
  }
}
