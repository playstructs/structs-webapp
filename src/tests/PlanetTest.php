<?php

use App\Constant\ApiParameters;
use App\Manager\PlanetManager;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\DriverManager;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Validator\Validator\ValidatorInterface;

class PlanetTest extends KernelTestCase
{
    /**
     * @dataProvider calcPlanetaryShieldHealthProvider
     */
    public function testCalcPlanetaryShieldHealth(
        int $blockStartRaid,
        int $firstLegalHeight,
        int $currentBlock,
        int $expectedShieldHealth
    ): void
    {
        self::bootKernel();

        $planetManager = new PlanetManager(
            $this->createStub(EntityManagerInterface::class),
            static::getContainer()->get(ValidatorInterface::class)
        );

        $this->assertSame(
            $expectedShieldHealth,
            $planetManager->calcPlanetaryShieldHealth($blockStartRaid, $firstLegalHeight, $currentBlock)
        );
    }

    public function calcPlanetaryShieldHealthProvider(): array
    {
        return [
            'No raid' => [0, 0, 5000, 100],
            'Opening block' => [1000, 1100, 1000, 100],
            'Behind the opening' => [1000, 1100, 999, 100],
            'Halfway' => [1000, 1100, 1050, 50],
            'Between 0 and 1' => [1000, 11000, 10999, 1],
            'First legal block' => [1000, 1100, 1100, 0],
            'Long broken' => [1000, 1100, 99999, 0],
        ];
    }

    /**
     * @dataProvider getPlanetaryShieldHealthProvider
     * @param string $planet_id
     * @param array|false $queryReturnValue
     * @param int $expectedHttpStatusCode
     * @param int $expectedErrorCount
     * @param mixed $expectedData
     * @return void
     * @throws \Doctrine\DBAL\Exception
     */
    public function testGetPlanetaryShieldHealth(
        string $planet_id,
        array|false $queryReturnValue,
        int $expectedHttpStatusCode,
        int $expectedErrorCount,
        mixed $expectedData
    ): void
    {
        // (1) boot the Symfony kernel
        self::bootKernel();

        // (2) use static::getContainer() to access the service container
        $container = static::getContainer();

        $connectionMock = $this->createMock(Connection::class);
        $connectionMock->expects($this->exactly($expectedErrorCount > 0 ? 0 : 1))
            ->method('fetchAssociative')
            ->with($this->anything(), [ApiParameters::PLANET_ID => $planet_id])
            ->willReturn($queryReturnValue);

        $entityManagerStub = $this->createStub(EntityManagerInterface::class);
        $entityManagerStub->method('getConnection')
            ->willReturn($connectionMock);

        $manager = new PlanetManager(
            $entityManagerStub,
            $container->get(ValidatorInterface::class),
        );

        $response = $manager->getPlanetaryShieldHealth($planet_id);

        $responseContent = json_decode($response->getContent(), true);

        $this->assertSame($expectedHttpStatusCode, $response->getStatusCode());
        $this->assertSame($expectedErrorCount, count($responseContent['errors']));
        $this->assertSame($expectedData, $responseContent['data']);
    }

    public function getPlanetaryShieldHealthProvider(): array
    {
        return [
            'No raid' => [
                '2-1',
                ['block_start_raid' => '0', 'first_legal_height' => '0', 'current_block' => 5000],
                Response::HTTP_OK,
                0,
                ['health' => 100]
            ],
            'Raid under way' => [
                '2-1',
                ['block_start_raid' => '1000', 'first_legal_height' => '1100', 'current_block' => 1025],
                Response::HTTP_OK,
                0,
                ['health' => 75]
            ],
            'Shield broken' => [
                '2-1',
                ['block_start_raid' => '1000', 'first_legal_height' => '1100', 'current_block' => 1100],
                Response::HTTP_OK,
                0,
                ['health' => 0]
            ],
            'Planet does not exist' => [
                '2-1',
                false,
                Response::HTTP_OK,
                0,
                null
            ],
            'Invalid param' => [
                '!2-1',
                false,
                Response::HTTP_BAD_REQUEST,
                1,
                null
            ],
        ];
    }

    public function testShieldHealthFollowsTheRaidProofRule(): void
    {
        $url = getenv('INTEGRATION_DATABASE_URL');
        if (!$url) {
            $this->markTestSkipped('Requires the disposable Sqitch database');
        }
        self::bootKernel();
        $db = DriverManager::getConnection(['url' => $url]);
        $db->beginTransaction();
        try {
            $db->executeStatement("INSERT INTO structs.planet(id,owner,status) VALUES ('2-990930','1-990930','active')");
            $db->executeStatement("INSERT INTO structs.planet_attribute(id,object_id,object_type,attribute_type,val) VALUES
                ('0-2-990930','2-990930','planet','planetaryShield',325),('10-2-990930','2-990930','planet','blockStartRaid',0)");
            $entityManager = $this->createStub(EntityManagerInterface::class);
            $entityManager->method('getConnection')->willReturn($db);
            $manager = new PlanetManager($entityManager, static::getContainer()->get(ValidatorInterface::class));
            $health = function (int $start, int $current) use ($db, $manager): int {
                $db->executeStatement('DELETE FROM structs.current_block');
                $db->executeStatement('INSERT INTO structs.current_block(chain,height) VALUES (\'fixture\',:height)', ['height' => $current]);
                $db->executeStatement("UPDATE structs.planet_attribute SET val=:start WHERE id='10-2-990930'", ['start' => $start]);
                $db->executeStatement('SET LOCAL ROLE structs_webapp');
                $db->executeStatement('SET LOCAL search_path=cache,public,structs');
                $response = $manager->getPlanetaryShieldHealth('2-990930');
                $db->executeStatement('RESET ROLE');
                $db->executeStatement('RESET search_path');

                return json_decode($response->getContent(), true)['data']['health'];
            };

            $this->assertSame(100, $health(0, 4796500), 'No raid leaves the shield whole');
            // A shield of 325 gives a range of 275, whose first legal age is 151.
            $this->assertSame(100, $health(4796000, 4796000));
            $this->assertSame(1, $health(4796000, 4796150));
            $this->assertSame(0, $health(4796000, 4796151));
        } finally {
            $db->rollBack();
            $db->close();
        }
    }
}
