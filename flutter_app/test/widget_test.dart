import 'package:flutter_app/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qr_flutter/qr_flutter.dart';

void main() {
  test('allows service price editing only for the configured admin', () {
    expect(
      canEditTerminalServicePrice(
        role: 'admin',
        email: 'dr.carter84@gmail.com',
      ),
      isTrue,
    );
    expect(
      canEditTerminalServicePrice(
        role: 'admin',
        email: ' DR.CARTER84@GMAIL.COM ',
      ),
      isTrue,
    );
    expect(
      canEditTerminalServicePrice(
        role: 'client',
        email: 'dr.carter84@gmail.com',
      ),
      isFalse,
    );
    expect(
      canEditTerminalServicePrice(
        role: 'admin',
        email: 'another-admin@example.com',
      ),
      isFalse,
    );
  });

  testWidgets('renders a BePay payment URI as a QR code', (tester) async {
    const paymentUri =
        'https://pay.payqr.kg/qr/#00020101021232890012test-provider-'
        'payload-01020111016103012111525442591131';

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: QrImageView(data: paymentUri, size: 280)),
      ),
    );
    await tester.pump();

    expect(find.byType(QrImageView), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  test('recognizes final BePay payment statuses', () {
    final success = QrPayment.fromJson({'status': 50, 'statusName': 'Success'});
    final failed = QrPayment.fromJson({'status': 30, 'statusName': 'Error'});
    final canceled = QrPayment.fromJson({
      'status': 40,
      'statusName': 'Canceled',
    });
    final pendingWithStatusError = QrPayment.fromJson({
      'status': 20,
      'statusName': 'In process',
      'statusError': 'Gateway status unavailable',
    });

    expect(success.isSuccess, isTrue);
    expect(success.isFailure, isFalse);
    expect(failed.isFailure, isTrue);
    expect(canceled.isFailure, isTrue);
    expect(pendingWithStatusError.isFailure, isFalse);
    expect(pendingWithStatusError.statusError, isNotEmpty);
  });
}
