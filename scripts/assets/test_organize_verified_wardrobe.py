from types import SimpleNamespace
import unittest
from unittest.mock import Mock

from organize_verified_wardrobe import organize
from staging_upload import AssetError
from wardrobe_delivery import BUCKET, checksum, keys
from wardrobe_pack import pack_rows


class ConditionalFailure(Exception):
    def __init__(self, code):
        self.response = {"ResponseMetadata": {"HTTPStatusCode": code}}


class OrganizeTests(unittest.TestCase):
    def setUp(self):
        self.s3 = Mock()
        self.s3.exceptions = SimpleNamespace(ClientError=ConditionalFailure)
        self.row = pack_rows(["top-05"])[0]
        self.sha = self.row["sha256"]
        self.tag = '"' + 'a' * 32 + '"'
        self.s3.head_object.return_value = {"ContentLength": self.row["size"], "ChecksumSHA256": checksum(self.sha)}

    def test_pins_source_and_never_replaces_existing_key(self):
        self.s3.copy_object.side_effect = ConditionalFailure(412)
        organize(self.s3, [self.row], {self.sha: self.tag})
        source, dest = keys(self.row)
        self.s3.copy_object.assert_called_once_with(Bucket=BUCKET, Key=dest,
            CopySource={"Bucket": BUCKET, "Key": source}, CopySourceIfMatch=self.tag,
            IfNoneMatch="*", ACL="bucket-owner-full-control", ChecksumAlgorithm="SHA256")
        self.s3.head_object.assert_called_once_with(Bucket=BUCKET, Key=dest, ChecksumMode="ENABLED")

    def test_rejects_stale_receipts_checksum_mismatch_and_denied_copy(self):
        with self.assertRaises(AssetError):
            organize(self.s3, [self.row], {"0" * 64: self.tag})
        self.s3.copy_object.assert_not_called()
        self.s3.head_object.return_value["ChecksumType"] = "COMPOSITE"
        with self.assertRaises(AssetError):
            organize(self.s3, [self.row], {self.sha: self.tag})
        self.s3.copy_object.side_effect = ConditionalFailure(403)
        with self.assertRaises(ConditionalFailure):
            organize(self.s3, [self.row], {self.sha: self.tag})
