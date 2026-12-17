import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError, URLError

from staging_upload import AssetError
import recover_private_hair as recovery
import wardrobe_delivery as delivery


class Response(io.BytesIO):
    status = 200

    def __init__(self, data, length=None):
        super().__init__(data)
        self.headers = {'Content-Length': str(len(data) if length is None else length)}


class Store:
    def __init__(self, data):
        self.data = data
        self.requests = []
        self.error = None
        self.length = len(data)
        self.on_open = None

    def open(self, request, timeout):
        assert request.get_method() == 'GET' and request.data is None
        assert 0 < timeout <= 60
        self.requests.append(request)
        if self.on_open:
            self.on_open()
        if self.error:
            raise self.error
        return Response(self.data, self.length)


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.repo = self.root / 'repo'
        self.catalog = self.repo / 'packages/wardrobe-catalog/fitted-hair.json'
        self.catalog.parent.mkdir(parents=True)
        self.data = b'glTF\x02\0\0\0\x10\0\0\0{}  '
        self.row = {'id': 'Space_Buns', 'sha256': hashlib.sha256(self.data).hexdigest(),
                    'size': len(self.data), 'url': '/models/characters/female/wardrobe/alpha/space-buns.glb'}
        self.catalog.write_text(json.dumps([self.row]))
        self.exports = self.root / 'private/exports'
        self.target = self.exports / 'space-buns.glb'
        self.ticket = self.root / 'private/ticket.cms'
        self.key = self.root / 'private/private.pem'
        self.object_key = 'staging/objects/' + self.row['sha256']
        self.url = 'https://' + delivery.HOST + '/' + self.object_key + '?signature=PRIVATE_SIGNING_DETAILS'
        self.grants = {self.object_key: {'get': self.url}}
        self.store = Store(self.data)
        self.args = ['--repo', str(self.repo), '--exports', str(self.exports), '--only', self.row['id']]
        self.ticket_args = ['--fetch', '--ticket', str(self.ticket), '--key', str(self.key)]

    def invoke(self, *, grants=None, payload=None, extra=(), ticket=True, returncode=0):
        if payload is None:
            payload = json.dumps(self.grants if grants is None else grants).encode()
        output, errors = io.StringIO(), io.StringIO()
        decrypted = subprocess.CompletedProcess(['openssl'], returncode, payload,
                                                b'PRIVATE_SIGNING_DETAILS')
        with patch.object(recovery.subprocess, 'run', return_value=decrypted) as decrypt, \
                patch.object(recovery, 'build_opener', return_value=self.store) as builder, \
                contextlib.redirect_stdout(output), contextlib.redirect_stderr(errors):
            result = recovery.run(self.args + (self.ticket_args if ticket else []) + list(extra))
        return result, output.getvalue(), errors.getvalue(), decrypt, builder

    def test_decrypt_once_get_only_verify_full_bytes_and_private_receipt(self):
        second = {**self.row, 'id': 'hair-01', 'url': '/models/characters/female/hair/Hair_01.glb'}
        self.catalog.write_text(json.dumps([self.row, second]))
        receipt = self.root / 'private/recovery.json'
        result, output, errors, decrypt, builder = self.invoke(
            extra=['--only', 'hair-01', '--receipt', str(receipt)])
        self.assertEqual(result, 0, errors)
        decrypt.assert_called_once()
        self.assertIn('-decrypt', decrypt.call_args.args[0])
        self.assertTrue(decrypt.call_args.kwargs['capture_output'])
        self.assertIsInstance(builder.call_args.args[0], delivery.NoRedirect)
        self.assertEqual(len(self.store.requests), 2)
        self.assertTrue(all(request.full_url == self.url for request in self.store.requests))
        self.assertEqual(self.target.read_bytes(), self.data)
        self.assertEqual((self.exports / 'Hair_01.glb').read_bytes(), self.data)
        self.assertEqual(self.target.stat().st_mode & 0o777, 0o600)
        report = json.loads(receipt.read_text())
        self.assertTrue(all(row['status'] == 'verified-recovered' for row in report['records']))
        self.assertNotIn('signature', receipt.read_text() + output + errors)
        self.assertFalse(list(self.exports.glob('.recover-*')))

    def test_unselected_and_put_grants_are_never_used(self):
        grants = {self.object_key: {'get': self.url, 'put': 'https://untrusted.invalid/?secret=1'},
                  'staging/objects/unselected': {'get': 'https://untrusted.invalid/?secret=2'}}
        result, _, errors, _, _ = self.invoke(grants=grants)
        self.assertEqual(result, 0, errors)
        self.assertEqual(len(self.store.requests), 1)
        self.assertEqual(self.store.requests[0].get_method(), 'GET')

    def test_stale_missing_and_malformed_grants_fail_before_network(self):
        invalid = [[], {}, {self.object_key: []}, {self.object_key: {'get': 12}},
                   {self.object_key: {'put': self.url}},
                   {'staging/objects/' + 'a' * 64: {'get': self.url}}]
        for grants in invalid:
            with self.subTest(grants=grants):
                result, _, errors, _, _ = self.invoke(grants=grants)
                self.assertEqual(result, 1)
                self.assertIn('Recovery ticket rejected', errors)
                self.assertFalse(self.store.requests)
                self.assertFalse(self.target.exists())
        for payload, code in [(b'PRIVATE_SIGNING_DETAILS is not JSON', 0),
                              (b'\xff PRIVATE_SIGNING_DETAILS', 0), (b'anything', 1)]:
            result, _, errors, _, _ = self.invoke(payload=payload, returncode=code)
            self.assertEqual(result, 1)
            self.assertNotIn('PRIVATE_SIGNING_DETAILS', errors)
            self.assertFalse(self.store.requests)

    def test_all_selected_grants_are_validated_before_the_first_get(self):
        second = {**self.row, 'id': 'hair-01', 'sha256': 'a' * 64,
                  'url': '/models/characters/female/hair/Hair_01.glb'}
        self.catalog.write_text(json.dumps([self.row, second]))
        result, _, errors, _, _ = self.invoke(extra=['--only', 'hair-01'])
        self.assertEqual(result, 1)
        self.assertIn('Missing current digest GET grant for hair-01', errors)
        self.assertFalse(self.store.requests)

    def test_scope_checks_exact_https_host_and_immutable_digest_path(self):
        prefix = 'https://' + delivery.HOST
        invalid = ['http://' + delivery.HOST + '/' + self.object_key + '?sig=x',
                   self.url.replace(delivery.HOST, 'other.invalid'),
                   self.url.replace(delivery.HOST, delivery.HOST + ':443'),
                   self.url.replace(delivery.HOST, 'user@' + delivery.HOST),
                   prefix + '/staging/objects/' + 'a' * 64 + '?sig=x',
                   prefix + '/staging/objects/hairstyles/space-buns.glb?sig=x',
                   prefix + '/' + self.object_key,
                   self.url + '#fragment', self.url + '\n',
                   'https://[invalid/?PRIVATE_SIGNING_DETAILS']
        for url in invalid:
            with self.subTest(url=url):
                result, _, errors, _, _ = self.invoke(grants={self.object_key: {'get': url}})
                self.assertEqual(result, 1)
                self.assertIn('Unexpected recovery GET destination', errors)
                self.assertNotIn('PRIVATE_SIGNING_DETAILS', errors)
                self.assertNotIn('https://', errors)
                self.assertFalse(self.store.requests)

    def test_http_expiry_redirect_and_network_errors_do_not_reveal_grants(self):
        for code, service_code in [(403, 'ExpiredToken'), (302, 'Redirect')]:
            body = f'<Error><Code>{service_code}</Code><Message>{self.url}</Message></Error>'.encode()
            self.store.error = HTTPError(self.url, code, self.url, {}, io.BytesIO(body))
            result, _, errors, _, _ = self.invoke()
            self.assertEqual(result, 1)
            self.assertIn(f'HTTP {code} ({service_code})', errors)
            self.assertNotIn(self.url, errors)
            self.assertFalse(self.target.exists())
        self.store.error = URLError('Failed ' + self.url)
        result, _, errors, _, _ = self.invoke()
        self.assertEqual(result, 1)
        self.assertIn('URLError', errors)
        self.assertNotIn('PRIVATE_SIGNING_DETAILS', errors)
        self.assertIsNone(delivery.NoRedirect().redirect_request(None, None, None, None, None, None))

    def test_wrong_body_hash_short_body_and_oversize_never_install(self):
        for data, expected in [(b'x' * len(self.data), 'remote-mismatch'),
                               (self.data[:-1], 'remote-mismatch'),
                               (self.data + b'overflow', 'recovery-failed')]:
            self.store.data = data
            self.store.length = len(self.data)
            result, output, _, _, _ = self.invoke()
            self.assertEqual(result, 1)
            self.assertIn(expected, output)
            self.assertFalse(self.target.exists())
            self.assertFalse(list(self.exports.glob('.recover-*')))
        self.store.data = self.data
        self.store.length = 'invalid'
        result, _, errors, _, _ = self.invoke()
        self.assertEqual(result, 1)
        self.assertIn('length differs', errors)
        self.assertFalse(self.target.exists())

    def test_existing_wrong_files_and_symlinks_are_kept_without_gets(self):
        self.exports.mkdir(parents=True)
        self.target.write_bytes(b'existing wrong file')
        result, output, _, _, _ = self.invoke()
        self.assertEqual(result, 1)
        self.assertIn('mismatch-kept', output)
        self.assertEqual(self.target.read_bytes(), b'existing wrong file')
        self.target.unlink()
        source = self.root / 'preserve.glb'
        source.write_bytes(self.data)
        self.target.symlink_to(source)
        result, output, _, _, _ = self.invoke()
        self.assertEqual(result, 1)
        self.assertIn('symlink-refused', output)
        self.assertTrue(self.target.is_symlink())
        self.assertEqual(source.read_bytes(), self.data)
        self.assertFalse(self.store.requests)

    def test_local_mode_and_matching_export_need_no_ticket_or_network(self):
        result, output, _, decrypt, builder = self.invoke(ticket=False)
        self.assertEqual(result, 1)
        self.assertIn('missing', output)
        self.target.write_bytes(self.data)
        result, output, _, decrypt, builder = self.invoke(ticket=False)
        self.assertEqual(result, 0)
        self.assertIn('verified-local', output)
        decrypt.assert_not_called()
        builder.assert_not_called()
        self.assertFalse(self.store.requests)

    def test_concurrent_file_is_never_replaced(self):
        self.store.on_open = lambda: self.target.write_bytes(b'concurrent export')
        result, output, _, _, _ = self.invoke()
        self.assertEqual(result, 1)
        self.assertIn('concurrent-file-kept', output)
        self.assertEqual(self.target.read_bytes(), b'concurrent export')

    def test_exclusive_install_closes_the_final_concurrent_creation_window(self):
        original_open = os.open
        def raced_open(path, flags, *args, **kwargs):
            if Path(path) == self.target and flags & os.O_EXCL:
                self.target.write_bytes(b'created just before install')
            return original_open(path, flags, *args, **kwargs)
        with patch.object(recovery.os, 'open', side_effect=raced_open):
            result, _, errors, _, _ = self.invoke()
        self.assertEqual(result, 1)
        self.assertIn('FileExistsError', errors)
        self.assertEqual(self.target.read_bytes(), b'created just before install')

    def test_ticket_options_and_private_path_boundaries(self):
        private_inside = self.repo / 'private.pem'
        link = self.root / 'linked-private.pem'
        link.symlink_to(private_inside)
        invalid = [['--fetch', '--ticket', str(self.ticket)],
                   ['--fetch', '--key', str(self.key)],
                   ['--ticket', str(self.ticket), '--key', str(self.key)],
                   self.ticket_args + ['--profile', 'existing-profile'],
                   ['--fetch', '--ticket', str(private_inside), '--key', str(self.key)],
                   ['--fetch', '--ticket', str(self.ticket), '--key', str(link)]]
        for extra in invalid:
            with self.subTest(extra=extra), contextlib.redirect_stderr(io.StringIO()), \
                    patch.object(recovery.subprocess, 'run') as decrypt:
                with self.assertRaises(SystemExit) as error:
                    recovery.run(self.args + extra)
                self.assertEqual(error.exception.code, 2)
                decrypt.assert_not_called()
        self.assertFalse(self.store.requests)

    @unittest.skipUnless(shutil.which('openssl'), 'OpenSSL is needed for the local encrypted roundtrip')
    def test_real_cms_roundtrip_and_wrong_private_key(self):
        key, cert = delivery.make_recipient(self.root / 'recipient')
        ticket = self.root / 'encrypted.cms'
        subprocess.run(['openssl', 'cms', '-encrypt', '-aes-256-gcm', '-binary', '-outform', 'DER',
                        '-out', str(ticket), str(cert)], input=json.dumps(self.grants).encode(),
                       check=True, capture_output=True)
        self.assertNotIn(b'PRIVATE_SIGNING_DETAILS', ticket.read_bytes())
        self.assertEqual(recovery.ticket_gets(ticket, key, [self.row]), {self.row['id']: self.url})
        wrong_key = self.root / 'wrong.pem'
        wrong_key.write_text('not a private key')
        with self.assertRaisesRegex(AssetError, 'private key cannot open'):
            recovery.ticket_gets(ticket, wrong_key, [self.row])
        self.assertFalse(self.store.requests)


if __name__ == '__main__':
    unittest.main()
