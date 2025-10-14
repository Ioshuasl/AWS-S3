import express from 'express'
import aws from 'aws-sdk';
import path from 'path';
import fs from 'fs';
import os from 'os'
import multer from 'multer'
import dotenv from 'dotenv'

dotenv.config()

// Configurar as credenciais da AWS
aws.config.update({
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    region: process.env.AWS_REGION
})

// Criar uma instância do S3
const s3 = new aws.S3();
const app = express();
const port = 3000;

// Configurar o multer para armazenar arquivos temporariamente
const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

app.get('/', (req,res) =>{
    res.send('hello world')
})

// Rota para upload de arquivos
// requisição post localhost:PORTA/upload seleciona o body form-data key voce vai digitar file e deois selecionar sua imagem
app.post('/upload', upload.single('file'), (req, res) => {
    const fileContent = req.file.buffer; // O conteúdo do arquivo
    const params = {
        Bucket: process.env.AWS_BUCKET_NAME,
        Key: req.file.originalname, // Nome do arquivo no S3
        Body: fileContent,
        ContentType: req.file.mimetype // Tipo de conteúdo do arquivo
    };

    s3.upload(params, (err, data) => {
        if (err) {
            return res.status(500).send('Erro ao fazer upload: ' + err);
        }
        res.send(`Arquivo enviado com sucesso. URL: ${data.Location}`);
    });
});

// requisição post localhost:PORTA/upload-multiple, no body form-data, a chave deve ser 'files'
// Você pode selecionar vários arquivos para essa mesma chave.
app.post('/upload-multiple', upload.array('files', 10), async (req, res) => {
    // Com upload.array(), os arquivos vêm em req.files (no plural) como um array.
    const files = req.files 

    if (!files || files.length === 0) {
        return res.status(400).send('Nenhum arquivo enviado.');
    }

    try {
        // 1. Cria um array de promessas, uma para cada upload de arquivo.
        const uploadPromises = files.map(file => {
            const nomeUnico = `${Date.now()}-${file.originalname}`; // Gera um nome único para evitar sobrescrever arquivos
            
            const params = {
                Bucket: process.env.AWS_BUCKET_NAME,
                Key: nomeUnico,
                Body: file.buffer,
                ContentType: file.mimetype
            };

            // s3.upload(params).promise() retorna uma promessa, ideal para async/await
            return s3.upload(params).promise();
        });

        // 2. Executa todas as promessas de upload em paralelo.
        const resultados = await Promise.all(uploadPromises);

        // 3. Extrai as URLs de todos os arquivos que foram enviados com sucesso.
        const urls = resultados.map(resultado => resultado.Location);

        // 4. Retorna uma resposta de sucesso com a lista de URLs.
        res.status(201).json({
            message: `${files.length} arquivos enviados com sucesso.`,
            urls: urls
        });

    } catch (err) {
        console.error('Erro ao fazer upload de múltiplos arquivos:', err);
        return res.status(500).send('Erro ao fazer upload dos arquivos.');
    }
});

// Rota para download de arquivos
// requisição get localhost:PORTA/download?url=LINK DO ARQUIVO DENTRO DO S3 QUE VOCE QUER INSTALAR
app.get('/download', (req, res) => {
    const fileUrl = req.query.url; // URL do arquivo no S3

    // Analisar a URL para obter o bucket e a chave do objeto
    const parsedUrl = new URL(fileUrl);
    const bucketName = parsedUrl.hostname.split('.')[0]; // Extrai o nome do bucket
    const objectKey = decodeURIComponent(parsedUrl.pathname.slice(1)); // Extrai a chave do objeto

    const params = {
        Bucket: bucketName,
        Key: objectKey
    };

    // Definir o caminho de download usando o nome do arquivo do S3
    const downloadPath = path.join(os.homedir(), 'Downloads', path.basename(objectKey));

    const file = fs.createWriteStream(downloadPath);
    s3.getObject(params)
        .createReadStream()
        .on('error', (err) => {
            console.error('Erro ao baixar o arquivo:', err);
            return res.status(500).send('Erro ao baixar o arquivo: ' + err);
        })
        .pipe(file)
        .on('finish', () => {
            res.send(`Arquivo baixado com sucesso para: ${downloadPath}`);
        });
});

app.listen(port, () => {
    console.log(`Servidor rodando em http://localhost:${port}`);
});