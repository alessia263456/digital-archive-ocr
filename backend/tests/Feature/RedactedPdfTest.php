<?php

namespace Tests\Feature;

use App\Services\DocumentPageRenderer;
use App\Services\RedactedPdf;
use Illuminate\Support\Facades\File;
use Symfony\Component\Process\Process;
use Tests\TestCase;

final class RedactedPdfTest extends TestCase
{
    public function test_invalid_box_leaves_no_derivative(): void
    {
        $work = sys_get_temp_dir().'/invalid-redaction-'.bin2hex(random_bytes(8));
        mkdir($work, 0700);
        $target = "$work/out.pdf";
        try {
            try {
                (new RedactedPdf)->create(base_path('tests/Fixtures/rendering/mark.pdf'), [
                    1 => [['left'=>299, 'top'=>0, 'width'=>2, 'height'=>1]],
                ], $target);
                self::fail('Expected an out-of-bounds box to fail.');
            } catch (\RuntimeException $error) {
                self::assertStringContainsString('Coordonate', $error->getMessage());
            }
            self::assertFileDoesNotExist($target);
            self::assertSame(['.', '..'], scandir($work));
        } finally {
            File::deleteDirectory($work);
        }
    }

    public function test_renderer_timeout_leaves_no_derivative_or_redaction_workspace(): void
    {
        $root = sys_get_temp_dir().'/redacted-timeout-'.bin2hex(random_bytes(8));
        mkdir($root, 0700);
        $target = "$root/out.pdf";
        $poppler = "$root/pdftoppm";
        file_put_contents($poppler, "#!/usr/local/bin/php\n<?php file_put_contents(__DIR__.'/pid', getmypid()); sleep(15);");
        chmod($poppler, 0700);
        $oldPath = getenv('PATH');
        try {
            putenv('PATH='.$root.':'.$oldPath);
            try {
                (new RedactedPdf(new DocumentPageRenderer(seconds: 0.5)))->create(
                    base_path('tests/Fixtures/rendering/mark.pdf'), [], $target,
                );
                self::fail('Expected the renderer to time out.');
            } catch (\RuntimeException $error) {
                self::assertStringContainsString('Timpul de conversie a expirat', $error->getMessage());
            }
            self::assertFileDoesNotExist($target);
            self::assertFileExists("$root/pid");
            self::assertDirectoryDoesNotExist('/proc/'.file_get_contents("$root/pid"));
            self::assertSame(['.', '..', 'pdftoppm', 'pid'], scandir($root));
        } finally {
            putenv('PATH='.$oldPath);
            File::deleteDirectory($root);
        }
    }

    public function test_rotated_coverage_and_text_removal(): void
    {
        $source = base_path('tests/Fixtures/rendering/text-rotation.pdf');
        $digest = hash_file('sha256', $source);
        $work = sys_get_temp_dir().'/pdf-test-'.bin2hex(random_bytes(8));
        mkdir($work, 0700);
        try {
            $extract = fn ($path) => (new Process(['pdftotext', $path, '-']))->mustRun()->getOutput();
            self::assertStringContainsString('MARKER', $extract($source));
            (new RedactedPdf)->create($source, [2 => [['left'=>115,'top'=>40,'width'=>68,'height'=>295]]], "$work/out.pdf");
            self::assertSame('', trim($extract("$work/out.pdf"), " \r\n\t\f"));
            $pages = (new DocumentPageRenderer)->render("$work/out.pdf", "$work/pages");
            self::assertCount(2, $pages);
            self::assertSame([300,600], [$pages[1]['width'],$pages[1]['height']]);
            $image = imagecreatefrompng($pages[1]['path']);
            foreach ([[116,41],[181,333]] as [$x,$y]) {
                self::assertSame(0, imagecolorat($image,$x,$y) & 0xffffff);
            }
            self::assertSame(0xffffff, imagecolorat($image,110,40) & 0xffffff);
            (new Process(['pdfimages','-f','2','-l','2','-png',"$work/out.pdf","$work/embedded"]))->mustRun();
            $pixels = imagecreatefrompng("$work/embedded-000.png");
            foreach ([[115,40],[182,40],[115,334],[182,334]] as [$x,$y]) {
                self::assertSame(0, imagecolorat($pixels,$x,$y) & 0xffffff);
            }
            foreach ([[114,40],[183,40],[115,39],[115,335]] as [$x,$y]) {
                self::assertSame(0xffffff, imagecolorat($pixels,$x,$y) & 0xffffff);
            }
            self::assertSame($digest, hash_file('sha256', $source));
        } finally {
            File::deleteDirectory($work);
        }
    }
}
