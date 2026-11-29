"""Create readable copies inside S3 using independently hash-verified source ETags."""
import json
import re
from pathlib import Path

from staging_upload import AssetError
from wardrobe_delivery import BUCKET, OWNER_ACL, REGION, checksum, keys
from wardrobe_pack import pack_rows


def organize(s3, rows, sources):
    by_sha = {row["sha256"]: row for row in rows}
    if not sources or any(sha not in by_sha or not isinstance(tag, str) or
                          not re.fullmatch(r'"[a-f0-9]{32}(?:-[1-9][0-9]*)?"', tag)
                          for sha, tag in sources.items()):
        raise AssetError("The source receipts must match the current wardrobe catalog")
    for sha, etag in sources.items():
        row = by_sha[sha]
        source, dest = keys(row)
        try:
            # Pin the exact object that the operator read and hashed, even for legacy multipart uploads.
            s3.copy_object(Bucket=BUCKET, Key=dest, CopySource={"Bucket": BUCKET, "Key": source},
                           CopySourceIfMatch=etag, IfNoneMatch="*", ACL=OWNER_ACL, ChecksumAlgorithm="SHA256")
        except s3.exceptions.ClientError as error:
            if error.response["ResponseMetadata"]["HTTPStatusCode"] != 412:
                raise
        meta = s3.head_object(Bucket=BUCKET, Key=dest, ChecksumMode="ENABLED")
        if (meta["ContentLength"] != row["size"] or meta.get("ChecksumType") == "COMPOSITE" or
                meta.get("ChecksumSHA256") != checksum(sha)):
            raise AssetError("Could not verify the named object: " + row["browsePath"])
        print("Verified " + row["browsePath"], flush=True)


if __name__ == "__main__":
    import boto3
    from botocore.exceptions import ClientError
    try:
        organize(boto3.client("s3", region_name=REGION), pack_rows(),
                 json.loads(Path(__file__).with_name("verified-wardrobe-sources.json").read_text()))
    except ClientError as error:
        meta = error.response.get("ResponseMetadata", {})
        raise SystemExit(f"AWS {error.operation_name}: {error.response['Error']['Code']} "
                         f"(request {meta.get('RequestId', 'unknown')})") from None
